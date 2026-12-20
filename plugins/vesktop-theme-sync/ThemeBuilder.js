.pragma library

// Pure colour maths and CSS assembly, kept free of Qt so it is easy to test.
// Palette values are "#rrggbb" strings.

const MARKER = "/* color options */";
const SHADE_STEP = 0.035;    // HSL lightness lost per shade, matches the original theme closely
const MIN_LIGHTNESS = 0.62;  // accent bases are lifted to this so buttons stay readable

// Where each "client" option in metadata.json keeps its themes. {home} and
// {config} are filled in by clientFolder(). Keep the keys in step with the
// options in metadata.json; tests/theme-builder.test.mjs checks that they are.
const CLIENT_FOLDERS = {
    "Vesktop": "{config}/vesktop/themes",
    "Flatpak": "{home}/.var/app/dev.vencord.Vesktop/config/vesktop/themes",
    "Vencord": "{config}/Vencord/themes",
    "Equibop": "{config}/equibop/themes"
};

function clientFolder(client, home, configHome) {
    const template = Object.prototype.hasOwnProperty.call(CLIENT_FOLDERS, client)
        ? CLIENT_FOLDERS[client]
        : CLIENT_FOLDERS.Vesktop;
    return template.replace("{home}", home).replace("{config}", configHome);
}

function parse(hex) {
    const h = hex.replace("#", "");
    return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255];
}

function toHex(r, g, b) {
    const channel = v => {
        const s = Math.max(0, Math.min(255, Math.round(v * 255))).toString(16);
        return s.length < 2 ? "0" + s : s;
    };
    return "#" + channel(r) + channel(g) + channel(b);
}

function rgbToHsl(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2, d = max - min;
    let h = 0, s = 0;
    if (d !== 0) {
        s = d / (1 - Math.abs(2 * l - 1));
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
        if (h < 0) h += 1;
    }
    return [h, s, l];
}

function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h * 6) % 2 - 1));
    const m = l - c / 2;
    const i = Math.floor(h * 6) % 6;
    let r = 0, g = 0, b = 0;
    if (i === 0) { r = c; g = x; }
    else if (i === 1) { r = x; g = c; }
    else if (i === 2) { g = c; b = x; }
    else if (i === 3) { g = x; b = c; }
    else if (i === 4) { r = x; b = c; }
    else { r = c; b = x; }
    return [r + m, g + m, b + m];
}

function withLightness(hex, adjust) {
    const rgb = parse(hex);
    const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    const lightness = Math.max(0, Math.min(1, adjust(hsl[2])));
    if (lightness === hsl[2])
        return hex;
    const out = hslToRgb(hsl[0], hsl[1], lightness);
    return toHex(out[0], out[1], out[2]);
}

function shiftL(hex, delta) {
    return withLightness(hex, l => l + delta);
}

function lift(hex, minimum) {
    return withLightness(hex, l => Math.max(l, minimum));
}

function rgba(hex, a) {
    const c = parse(hex);
    return "rgba(" + Math.round(c[0] * 255) + ", " + Math.round(c[1] * 255) + ", " + Math.round(c[2] * 255) + ", " + a + ")";
}

function statusBlock(keepStatus) {
    const lines = keepStatus
        ? ["--online: #43a25a;", "--dnd: #d83a42;", "--idle: #ca9654;", "--streaming: #593695;", "--offline: #83838b;"]
        : ["--online: var(--green-2);", "--dnd: var(--red-2);", "--idle: var(--yellow-2);", "--streaming: var(--purple-2);", "--offline: var(--text-4);"];
    return lines.map(line => "  " + line).join("\n");
}

// p: { onPrimary, onSurface, outline, surfaceContainerHigh, surfaceContainer,
//      surfaceContainerLowest, surfaceContainerLow, primary, error, secondary, tertiary }
function colourBlock(p, keepStatus) {
    const t3 = p.onSurface, t4 = p.outline;
    const hueNames = ["red", "green", "blue", "yellow", "purple"];
    const hues = {
        red: lift(p.error, MIN_LIGHTNESS),
        green: lift(p.secondary, MIN_LIGHTNESS),
        blue: lift(p.primary, MIN_LIGHTNESS),
        yellow: lift(p.tertiary, MIN_LIGHTNESS),
        purple: lift(p.tertiary, MIN_LIGHTNESS)
    };
    const accents = [1, 2, 3, 4, 5].map(n => `  --accent-${n}: var(--blue-${n});`).join("\n");
    const shades = hueNames.map(name =>
        [1, 2, 3, 4, 5].map(n => `  --${name}-${n}: ${shiftL(hues[name], -SHADE_STEP * (n - 1))};`).join("\n")
    ).join("\n");
    return `:root {
  --colors: on; /* turn off to use discord default colors */
  /* text colors */
  --text-0: ${p.onPrimary};
  --text-1: ${shiftL(t3, 0.012)};
  --text-2: ${shiftL(t3, 0.006)};
  --text-3: ${t3};
  --text-4: ${t4};
  --text-5: ${t4};
  /* background and dark colors */
  --bg-1: ${p.surfaceContainerHigh};
  --bg-2: ${p.surfaceContainer};
  --bg-3: ${p.surfaceContainerLowest};
  --bg-4: ${p.surfaceContainerLow};
  --hover: ${rgba(t3, 0.08)};
  --active: ${rgba(t3, 0.1)};
  --active-2: ${rgba(t3, 0.2)};
  --message-hover: ${rgba(t3, 0.08)};
  /* accent colors */
${accents}
  --accent-new: var(--red-1);
  --mention: linear-gradient(to right, color-mix(in hsl, var(--blue-2), transparent 90%) 40%, transparent);
  --mention-hover: linear-gradient(to right, color-mix(in hsl, var(--blue-2), transparent 95%) 40%, transparent);
  --reply: linear-gradient(to right, color-mix(in hsl, var(--text-3), transparent 90%) 40%, transparent);
  --reply-hover: linear-gradient(to right, color-mix(in hsl, var(--text-3), transparent 95%) 40%, transparent);
  /* status indicator colors */
${statusBlock(keepStatus)}
  /* border colors */
  --border-light: ${rgba(t4, 0)};
  --border: ${rgba(t4, 0.2)};
  --button-border: ${rgba(t4, 0)};
  /* base colors */
${shades}
}
`;
}

function build(baseText, p, keepStatus) {
    const i = baseText.indexOf(MARKER);
    let head = i >= 0 ? baseText.slice(0, i) : baseText.replace(/\s*$/, "\n\n");
    head = head.replace(/(--bg-floating:\s*)#[0-9a-fA-F]{3,8}/, "$1" + p.surfaceContainerLowest);
    return head + MARKER + "\n" + colourBlock(p, keepStatus);
}
