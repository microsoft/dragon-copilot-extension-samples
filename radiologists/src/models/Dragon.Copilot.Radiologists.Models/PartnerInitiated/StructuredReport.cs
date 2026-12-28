using System.Collections.ObjectModel;
using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Serialization;

namespace Dragon.Copilot.Radiologists.Models;

/// <summary>
/// A structured report made up of named sections.
/// </summary>
/// <remarks>
/// Corresponds to the StructuredReport definition in draft-report-schema.json.
/// </remarks>
public class StructuredReport
{
    /// <summary>
    /// Gets or sets how section content is encoded: <c>plain_text</c> or <c>markdown</c>.
    /// </summary>
    [JsonPropertyName("format")]
    public string Format { get; set; } = null!;

    /// <summary>
    /// Gets or sets the report sections.
    /// </summary>
    /// <remarks>
    /// Required when deserializing, so a payload without it fails rather than defaulting to an empty
    /// list. A structured report created in code starts with an empty list to add sections to.
    /// </remarks>
    [JsonPropertyName("sections")]
    [JsonRequired]
    [SuppressMessage("Usage", "CA2227:Collection properties should be read only", Justification = "Needed for deserialization of partner payloads")]
    public Collection<Section> Sections { get; set; } = new Collection<Section>();
}
