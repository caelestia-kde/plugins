#version 440

// Pass 1: one output pixel per character cell. The source is the wallpaper
// rendered at 4x4 texels per cell; its sixteen texels are averaged.

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 grid; // columns, rows
};

layout(binding = 1) uniform sampler2D source;

void main()
{
    vec2 cell = floor(qt_TexCoord0 * grid);
    // Four bilinear fetches average the same sixteen texels as a 4x4 box:
    // a texel centre sits at half-integer texel coords, so sampling at
    // integer coords (t = 4*cell + 1 and 4*cell + 3) lands exactly between
    // four texel centres; each fetch blends them at 0.25, and the four
    // fetches together cover every texel of the block once.
    vec3 sum = vec3(0.0);
    for (int qy = 0; qy < 2; ++qy)
        for (int qx = 0; qx < 2; ++qx)
            sum += texture(source, (cell + vec2(0.25 + 0.5 * float(qx),
                                                0.25 + 0.5 * float(qy))) / grid).rgb;
    fragColor = vec4(sum / 4.0, 1.0);
}
