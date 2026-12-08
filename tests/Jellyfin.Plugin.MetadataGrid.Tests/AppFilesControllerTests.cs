using Jellyfin.Plugin.MetadataGrid.Api;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace Jellyfin.Plugin.MetadataGrid.Tests;

public class AppFilesControllerTests
{
    private static AppFilesController ControllerFor(string requestPath)
    {
        var context = new DefaultHttpContext();
        context.Request.Path = requestPath;
        return new AppFilesController { ControllerContext = new ControllerContext { HttpContext = context } };
    }

    [Fact]
    public void The_app_root_without_a_slash_redirects_to_the_root_with_one()
    {
        var result = ControllerFor("/MetadataGrid/app").GetAppFile(null);

        var redirect = Assert.IsType<RedirectResult>(result);
        Assert.Equal("app/", redirect.Url);
    }

    [Fact]
    public void The_app_root_serves_index_html_and_must_be_revalidated()
    {
        var controller = ControllerFor("/MetadataGrid/app/");
        var result = controller.GetAppFile(null);

        var file = Assert.IsType<FileStreamResult>(result);
        Assert.Equal("text/html", file.ContentType);
        Assert.Equal("no-cache", controller.Response.Headers.CacheControl.ToString());
        Assert.Equal("nosniff", controller.Response.Headers.XContentTypeOptions.ToString());
    }

    [Fact]
    public void Fingerprinted_assets_are_cached_for_a_year()
    {
        var script = EmbeddedAppFiles.Default.Paths.First(p => p.EndsWith(".js", StringComparison.Ordinal));
        var controller = ControllerFor("/MetadataGrid/app/" + script);
        var result = controller.GetAppFile(script);

        var file = Assert.IsType<FileStreamResult>(result);
        Assert.Equal("text/javascript", file.ContentType);
        Assert.Contains("immutable", controller.Response.Headers.CacheControl.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public void Unknown_files_are_not_found()
    {
        Assert.IsType<NotFoundResult>(ControllerFor("/MetadataGrid/app/nope.js").GetAppFile("nope.js"));
    }
}
