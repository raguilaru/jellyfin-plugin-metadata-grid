using System;
using System.Net.Mime;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.StaticFiles;

namespace Jellyfin.Plugin.MetadataGrid.Api;

/// <summary>
/// Serves the embedded web app at <c>/MetadataGrid/app/</c>.
/// </summary>
/// <remarks>
/// Anonymous on purpose: an iframe's <c>src</c> cannot carry the
/// <c>Authorization</c> header, and these are static files with no user data.
/// Every API call the app then makes carries the admin's token. ADR 0003.
/// </remarks>
[ApiController]
[AllowAnonymous]
[Route("MetadataGrid")]
public class AppFilesController : ControllerBase
{
    private const string ImmutableCache = "public, max-age=31536000, immutable";
    private const string Revalidate = "no-cache";

    private static readonly FileExtensionContentTypeProvider _contentTypes = new();

    private readonly EmbeddedAppFiles _files = EmbeddedAppFiles.Default;

    /// <summary>
    /// Gets a file of the web app.
    /// </summary>
    /// <param name="path">The path below the app's root; empty for <c>index.html</c>.</param>
    /// <response code="200">The file.</response>
    /// <response code="302">Redirect from <c>/MetadataGrid/app</c> to <c>/MetadataGrid/app/</c>.</response>
    /// <response code="404">No such file.</response>
    /// <returns>The file, a redirect, or not found.</returns>
    [HttpGet("app/{**path}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status302Found)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult GetAppFile([FromRoute] string? path)
    {
        // The app uses relative asset URLs, so its root must end in a slash.
        // (Endpoint routing treats the trailing slash as optional, hence the check here.)
        var requestPath = Request.Path.Value ?? string.Empty;
        if (string.IsNullOrEmpty(path) && !requestPath.EndsWith('/'))
        {
            return Redirect("app/");
        }

        var stream = _files.Open(path, out var resolvedPath);
        if (stream is null)
        {
            return NotFound();
        }

        if (!_contentTypes.TryGetContentType(resolvedPath, out var contentType))
        {
            contentType = MediaTypeNames.Application.Octet;
        }

        // Vite fingerprints everything under assets/; index.html must always be revalidated.
        Response.Headers.CacheControl = resolvedPath.StartsWith("assets/", StringComparison.Ordinal) ? ImmutableCache : Revalidate;
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(stream, contentType);
    }
}
