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
    // each fetch lands exactly between four texels, so its four weights are
    // even, and averaging the four fetches gives the block average.
    vec3 sum = vec3(0.0);
    for (int qy = 0; qy < 2; ++qy)
        for (int qx = 0; qx < 2; ++qx)
            sum += texture(source, (cell + vec2(0.125 + 0.5 * float(qx),
                                                0.125 + 0.5 * float(qy))) / grid).rgb;
    fragColor = vec4(sum / 4.0, 1.0);
}
