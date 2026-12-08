using System;
using System.Collections.Generic;
using Jellyfin.Plugin.MetadataGrid.Configuration;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.MetadataGrid;

/// <summary>
/// The Metadata Grid plugin: a spreadsheet-style bulk metadata editor for administrators.
/// </summary>
public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    /// <summary>
    /// The manifest name of the dashboard page that hosts the app in an iframe.
    /// </summary>
    public const string DashboardPageResource = "Jellyfin.Plugin.MetadataGrid.Web.dashboardPage.html";

    /// <summary>
    /// The plugin page name; the dashboard route is <c>configurationpage?name=MetadataGrid</c>.
    /// </summary>
    public const string PageName = "MetadataGrid";

    /// <summary>
    /// Initializes a new instance of the <see cref="Plugin"/> class.
    /// </summary>
    /// <param name="applicationPaths">Instance of the <see cref="IApplicationPaths"/> interface.</param>
    /// <param name="xmlSerializer">Instance of the <see cref="IXmlSerializer"/> interface.</param>
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
        Instance = this;
    }

    /// <inheritdoc />
    public override string Name => "Metadata Grid";

    /// <inheritdoc />
    public override Guid Id => Guid.Parse("5e7923ff-3f91-4b92-97d4-a1bf6c782290");

    /// <inheritdoc />
    public override string Description => "Spreadsheet-style bulk metadata editor: edit many items at once, export and import CSV, and report the values in use.";

    /// <summary>
    /// Gets the current plugin instance.
    /// </summary>
    public static Plugin? Instance { get; private set; }

    /// <inheritdoc />
    public IEnumerable<PluginPageInfo> GetPages()
    {
        return
        [
            new PluginPageInfo
            {
                Name = PageName,
                DisplayName = "Metadata Grid",
                EmbeddedResourcePath = DashboardPageResource,
                EnableInMainMenu = true,
                MenuSection = "server",
                MenuIcon = "table_chart"
            }
        ];
    }
}
