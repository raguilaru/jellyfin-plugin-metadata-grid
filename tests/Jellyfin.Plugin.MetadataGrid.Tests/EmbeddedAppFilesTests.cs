using System.Reflection;
using Xunit;

namespace Jellyfin.Plugin.MetadataGrid.Tests;

public class EmbeddedAppFilesTests
{
    // Not typeof(Plugin): loading that type needs the Jellyfin server assemblies,
    // which the plugin references for compilation only.
    private static readonly Assembly PluginAssembly = typeof(EmbeddedAppFiles).Assembly;

    [Fact]
    public void The_Vite_build_is_embedded_in_the_plugin_assembly()
    {
        var files = EmbeddedAppFiles.Default;

        Assert.Contains("index.html", files.Paths);
        Assert.Contains(files.Paths, p => p.StartsWith("assets/", StringComparison.Ordinal) && p.EndsWith(".js", StringComparison.Ordinal));
        Assert.Contains(files.Paths, p => p.StartsWith("assets/", StringComparison.Ordinal) && p.EndsWith(".css", StringComparison.Ordinal));
    }

    [Fact]
    public void The_embedded_index_references_its_assets_relatively()
    {
        using var stream = EmbeddedAppFiles.Default.Open(string.Empty, out var resolved);
        Assert.NotNull(stream);
        Assert.Equal("index.html", resolved);
        using var reader = new StreamReader(stream);
        var html = reader.ReadToEnd();

        // A relative base keeps the app working below any Jellyfin base URL.
        Assert.Contains("src=\"./assets/", html, StringComparison.Ordinal);
        Assert.DoesNotContain("src=\"/assets/", html, StringComparison.Ordinal);
    }

    [Fact]
    public void The_dashboard_page_is_embedded_under_the_name_the_plugin_announces()
    {
        Assert.Contains(Plugin.DashboardPageResource, PluginAssembly.GetManifestResourceNames());
    }

    [Theory]
    [InlineData(null, "index.html")]
    [InlineData("", "index.html")]
    [InlineData("/", "index.html")]
    [InlineData("assets/app.js", "assets/app.js")]
    [InlineData("/assets\\app.js", "assets/app.js")]
    public void Paths_are_normalized(string? input, string expected)
    {
        Assert.Equal(expected, EmbeddedAppFiles.NormalizePath(input));
    }

    [Theory]
    [InlineData("../Jellyfin.Plugin.MetadataGrid.dll")]
    [InlineData("assets/../../secret")]
    [InlineData("Jellyfin.Plugin.MetadataGrid.Web.dashboardPage.html")]
    [InlineData("missing.js")]
    public void Only_embedded_app_files_can_be_opened(string path)
    {
        Assert.Null(EmbeddedAppFiles.Default.Open(path, out _));
    }
}
