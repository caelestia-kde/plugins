#version 440

// Pass 2: for every screen pixel, find its cell, pick the ramp character for
// the cell's brightness and look that character up in the glyph atlas.

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 itemSize;      // size of this item
    vec2 cellSize;      // size of one character cell, same unit
    vec2 grid;          // columns, rows
    float glyphCount;
    float colorMode;    // 0 original, 1 mono, 2 one-bit
    float invertRamp;
    float cut;          // one-bit brightness cut, 0..1
    float opaqueBackground;
    vec4 monoColor;
    vec4 backgroundColor;
};

layout(binding = 1) uniform sampler2D cells;
layout(binding = 2) uniform sampler2D atlas; // glyphCount cells in one row

void main()
{
    vec2 pos = qt_TexCoord0 * itemSize;
    vec2 cell = floor(pos / cellSize);
    vec4 back = opaqueBackground > 0.5 ? vec4(backgroundColor.rgb, 1.0) : vec4(0.0);

    // The strip below the last full row is plain background.
    if (cell.x >= grid.x || cell.y >= grid.y) {
        fragColor = back * qt_Opacity;
        return;
    }

    vec3 color = texture(cells, (cell + 0.5) / grid).rgb;
    float lum = dot(color, vec3(0.299, 0.587, 0.114));

    float last = glyphCount - 1.0;
    float index = colorMode > 1.5 ? (lum >= cut ? last : 0.0) : floor(lum * last + 0.5);
    if (invertRamp > 0.5)
        index = last - index;

    vec2 local = clamp(pos / cellSize - cell, 0.0, 1.0);
    float coverage = texture(atlas, vec2((index + local.x) / glyphCount, local.y)).a;

    vec3 ink = colorMode > 0.5 ? monoColor.rgb : color;
    // Premultiplied alpha, as the scene graph expects.
    fragColor = (vec4(ink, 1.0) * coverage + back * (1.0 - coverage)) * qt_Opacity;
}
