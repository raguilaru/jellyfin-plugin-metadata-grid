using System;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.IO;
using System.Linq;
using System.Reflection;

namespace Jellyfin.Plugin.MetadataGrid;

/// <summary>
/// The web app's files, embedded in this assembly at build time under
/// <see cref="ResourcePrefix"/>. Lookups go through a fixed table of the
/// embedded names, so a request can never reach anything else.
/// </summary>
public sealed class EmbeddedAppFiles
{
    /// <summary>
    /// The logical-name prefix the project file gives every embedded web file.
    /// </summary>
    public const string ResourcePrefix = "MetadataGrid.App/";

    /// <summary>
    /// The file served for the app's root.
    /// </summary>
    public const string IndexFile = "index.html";

    private readonly Assembly _assembly;
    private readonly Dictionary<string, string> _resourceByPath;

    /// <summary>
    /// Initializes a new instance of the <see cref="EmbeddedAppFiles"/> class.
    /// </summary>
    /// <param name="assembly">The assembly holding the embedded files.</param>
    public EmbeddedAppFiles(Assembly assembly)
    {
        ArgumentNullException.ThrowIfNull(assembly);
        _assembly = assembly;
        _resourceByPath = assembly.GetManifestResourceNames()
            .Where(name => name.StartsWith(ResourcePrefix, StringComparison.Ordinal))
            .ToDictionary(name => NormalizePath(name[ResourcePrefix.Length..]), name => name, StringComparer.Ordinal);
    }

    /// <summary>
    /// Gets the files embedded in the plugin assembly.
    /// </summary>
    public static EmbeddedAppFiles Default { get; } = new(typeof(EmbeddedAppFiles).Assembly);

    /// <summary>
    /// Gets the relative paths of every embedded file.
    /// </summary>
    public IReadOnlyCollection<string> Paths => _resourceByPath.Keys;

    /// <summary>
    /// Turns a request path into the key of an embedded file: forward slashes,
    /// no leading slash, and <see cref="IndexFile"/> for the root.
    /// </summary>
    /// <param name="path">The path below the app's root, as requested.</param>
    /// <returns>The normalized relative path.</returns>
    public static string NormalizePath(string? path)
    {
        var normalized = (path ?? string.Empty).Replace('\\', '/').TrimStart('/');
        return normalized.Length == 0 ? IndexFile : normalized;
    }

    /// <summary>
    /// Opens an embedded file.
    /// </summary>
    /// <param name="path">The path below the app's root, as requested.</param>
    /// <param name="resolvedPath">The normalized path of the file that was found.</param>
    /// <returns>The file's stream, or <c>null</c> when no such file is embedded.</returns>
    public Stream? Open(string? path, out string resolvedPath)
    {
        resolvedPath = NormalizePath(path);
        return _resourceByPath.TryGetValue(resolvedPath, out var resource)
            ? _assembly.GetManifestResourceStream(resource)
            : null;
    }

    /// <summary>
    /// Whether a file is embedded at the given path.
    /// </summary>
    /// <param name="path">The path below the app's root.</param>
    /// <returns><c>true</c> if the file exists.</returns>
    public bool Contains([NotNullWhen(true)] string? path) => _resourceByPath.ContainsKey(NormalizePath(path));
}
