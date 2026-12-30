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
    vec3 sum = vec3(0.0);
    for (int y = 0; y < 4; ++y)
        for (int x = 0; x < 4; ++x)
            sum += texture(source, (cell + (vec2(x, y) + 0.5) / 4.0) / grid).rgb;
    fragColor = vec4(sum / 16.0, 1.0);
}
