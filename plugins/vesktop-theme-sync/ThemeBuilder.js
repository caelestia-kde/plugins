.pragma library

// Pure colour maths and CSS assembly, kept free of Qt so it is easy to test.
// Palette values are "#rrggbb" strings.

var MARKER = "/* color options */";
var SHADE_STEP = 0.035;    // HSL lightness lost per shade, matches the original theme closely
var MIN_LIGHTNESS = 0.62;  // accent bases are lifted to this so buttons stay readable

// Where each "client" option in metadata.json keeps its themes. {home} and
// {config} are filled in by clientFolder(). Keep the keys in step with the
// options in metadata.json; tests/theme-builder.test.mjs checks that they are.
var CLIENT_FOLDERS = {
    "Vesktop": "{config}/vesktop/themes",
    "Flatpak": "{home}/.var/app/dev.vencord.Vesktop/config/vesktop/themes",
    "Vencord": "{config}/Vencord/themes",
    "Equibop": "{config}/equibop/themes"
};

function clientFolder(client, home, configHome) {
    var t = CLIENT_FOLDERS.hasOwnProperty(client) ? CLIENT_FOLDERS[client] : CLIENT_FOLDERS.Vesktop;
    return t.replace("{home}", home).replace("{config}", configHome);
}

function parse(hex) {
    var h = hex.replace("#", "");
    return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255];
}

function toHex(r, g, b) {
    function c(v) {
        var s = Math.max(0, Math.min(255, Math.round(v * 255))).toString(16);
        return s.length < 2 ? "0" + s : s;
    }
    return "#" + c(r) + c(g) + c(b);
}

function rgbToHsl(r, g, b) {
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 2, h = 0, s = 0, d = max - min;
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
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs((h * 6) % 2 - 1));
    var m = l - c / 2, r = 0, g = 0, b = 0, i = Math.floor(h * 6) % 6;
    if (i === 0) { r = c; g = x; }
    else if (i === 1) { r = x; g = c; }
    else if (i === 2) { g = c; b = x; }
    else if (i === 3) { g = x; b = c; }
    else if (i === 4) { r = x; b = c; }
    else { r = c; b = x; }
    return [r + m, g + m, b + m];
}

function shiftL(hex, delta) {
    var rgb = parse(hex), hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    var o = hslToRgb(hsl[0], hsl[1], Math.max(0, Math.min(1, hsl[2] + delta)));
    return toHex(o[0], o[1], o[2]);
}

function lift(hex, minimum) {
    var rgb = parse(hex), hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    if (hsl[2] >= minimum) return hex;
    var o = hslToRgb(hsl[0], hsl[1], minimum);
    return toHex(o[0], o[1], o[2]);
}

function rgba(hex, a) {
    var c = parse(hex);
    return "rgba(" + Math.round(c[0] * 255) + ", " + Math.round(c[1] * 255) + ", " + Math.round(c[2] * 255) + ", " + a + ")";
}

// p: { onPrimary, onSurface, outline, surfaceContainerHigh, surfaceContainer,
//      surfaceContainerLowest, surfaceContainerLow, primary, error, secondary, tertiary }
function colourBlock(p, keepStatus) {
    var t3 = p.onSurface, t4 = p.outline;
    var hues = {
        red: lift(p.error, MIN_LIGHTNESS),
        green: lift(p.secondary, MIN_LIGHTNESS),
        blue: lift(p.primary, MIN_LIGHTNESS),
        yellow: lift(p.tertiary, MIN_LIGHTNESS),
        purple: lift(p.tertiary, MIN_LIGHTNESS)
    };
    var L = [];
    L.push(":root {");
    L.push("  --colors: on; /* turn off to use discord default colors */");
    L.push("  /* text colors */");
    L.push("  --text-0: " + p.onPrimary + ";");
    L.push("  --text-1: " + shiftL(t3, 0.012) + ";");
    L.push("  --text-2: " + shiftL(t3, 0.006) + ";");
    L.push("  --text-3: " + t3 + ";");
    L.push("  --text-4: " + t4 + ";");
    L.push("  --text-5: " + t4 + ";");
    L.push("  /* background and dark colors */");
    L.push("  --bg-1: " + p.surfaceContainerHigh + ";");
    L.push("  --bg-2: " + p.surfaceContainer + ";");
    L.push("  --bg-3: " + p.surfaceContainerLowest + ";");
    L.push("  --bg-4: " + p.surfaceContainerLow + ";");
    L.push("  --hover: " + rgba(t3, 0.08) + ";");
    L.push("  --active: " + rgba(t3, 0.1) + ";");
    L.push("  --active-2: " + rgba(t3, 0.2) + ";");
    L.push("  --message-hover: " + rgba(t3, 0.08) + ";");
    L.push("  /* accent colors */");
    for (var n = 1; n <= 5; n++) L.push("  --accent-" + n + ": var(--blue-" + n + ");");
    L.push("  --accent-new: var(--red-1);");
    L.push("  --mention: linear-gradient(to right, color-mix(in hsl, var(--blue-2), transparent 90%) 40%, transparent);");
    L.push("  --mention-hover: linear-gradient(to right, color-mix(in hsl, var(--blue-2), transparent 95%) 40%, transparent);");
    L.push("  --reply: linear-gradient(to right, color-mix(in hsl, var(--text-3), transparent 90%) 40%, transparent);");
    L.push("  --reply-hover: linear-gradient(to right, color-mix(in hsl, var(--text-3), transparent 95%) 40%, transparent);");
    L.push("  /* status indicator colors */");
    if (keepStatus) {
        L.push("  --online: #43a25a;", "  --dnd: #d83a42;", "  --idle: #ca9654;", "  --streaming: #593695;", "  --offline: #83838b;");
    } else {
        L.push("  --online: var(--green-2);", "  --dnd: var(--red-2);", "  --idle: var(--yellow-2);", "  --streaming: var(--purple-2);", "  --offline: var(--text-4);");
    }
    L.push("  /* border colors */");
    L.push("  --border-light: " + rgba(t4, 0) + ";");
    L.push("  --border: " + rgba(t4, 0.2) + ";");
    L.push("  --button-border: " + rgba(t4, 0) + ";");
    L.push("  /* base colors */");
    var names = ["red", "green", "blue", "yellow", "purple"];
    for (var i = 0; i < names.length; i++)
        for (var k = 1; k <= 5; k++)
            L.push("  --" + names[i] + "-" + k + ": " + shiftL(hues[names[i]], -SHADE_STEP * (k - 1)) + ";");
    L.push("}");
    return L.join("\n") + "\n";
}

function build(baseText, p, keepStatus) {
    var i = baseText.indexOf(MARKER);
    var head = i >= 0 ? baseText.slice(0, i) : baseText.replace(/\s*$/, "\n\n");
    head = head.replace(/(--bg-floating:\s*)#[0-9a-fA-F]{3,8}/, "$1" + p.surfaceContainerLowest);
    return head + MARKER + "\n" + colourBlock(p, keepStatus);
}
