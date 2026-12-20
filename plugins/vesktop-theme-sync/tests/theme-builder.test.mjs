import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const names = ["parse", "rgbToHsl", "shiftL", "lift", "rgba", "colourBlock", "build", "clientFolder", "CLIENT_FOLDERS", "MARKER", "MIN_LIGHTNESS"]
const source = readFileSync(new URL("../ThemeBuilder.js", import.meta.url), "utf8").replace(/^\.pragma library\s*$/m, "")
const T = new Function(source + "\nreturn { " + names.join(", ") + " }")()
const metadata = JSON.parse(readFileSync(new URL("../metadata.json", import.meta.url), "utf8"))
const baseCss = readFileSync(new URL("../base.css", import.meta.url), "utf8")

const palette = {
  onPrimary: "#0d4845", onSurface: "#dce8e6", outline: "#6d7876",
  surfaceContainerHigh: "#1d2827", surfaceContainer: "#192120",
  surfaceContainerLow: "#131b1a", surfaceContainerLowest: "#0a0f0f",
  primary: "#9bd0cc", error: "#ffb4ab", secondary: "#b1ccc8", tertiary: "#b5c8e8"
}

const lightness = hex => {
  const [r, g, b] = T.parse(hex)
  return T.rgbToHsl(r, g, b)[2]
}

test("shiftL by zero round-trips a colour", () => {
  for (const hex of ["#9bd0cc", "#ffb4ab", "#0a0f0f", "#ffffff", "#6d7876"])
    assert.equal(T.shiftL(hex, 0), hex)
})

test("shiftL moves lightness and clamps at the ends", () => {
  assert.ok(lightness(T.shiftL("#9bd0cc", -0.1)) < lightness("#9bd0cc"))
  assert.equal(T.shiftL("#9bd0cc", 5), "#ffffff")
  assert.equal(T.shiftL("#9bd0cc", -5), "#000000")
})

test("shiftL matches the shades of the original theme", () => {
  // blue-2 and blue-5 of the original file, derived from blue-1 = #9bd0cc
  assert.equal(T.shiftL("#9bd0cc", -0.035), "#8fcac6")
  assert.equal(T.shiftL("#9bd0cc", -0.14), "#6ab9b3")
})

test("lift raises dark colours to the minimum and leaves light ones alone", () => {
  assert.equal(T.lift("#ffb4ab", T.MIN_LIGHTNESS), "#ffb4ab")
  const lifted = T.lift("#3a0a08", T.MIN_LIGHTNESS)
  assert.ok(lightness(lifted) >= T.MIN_LIGHTNESS - 0.01)
})

test("greys and black do not produce NaN", () => {
  for (const hex of ["#000000", "#808080", "#ffffff"]) {
    assert.match(T.shiftL(hex, -0.035), /^#[0-9a-f]{6}$/)
    assert.match(T.lift(hex, T.MIN_LIGHTNESS), /^#[0-9a-f]{6}$/)
  }
})

test("rgba formats channels and alpha", () => {
  assert.equal(T.rgba("#dce8e6", 0.08), "rgba(220, 232, 230, 0.08)")
  assert.equal(T.rgba("#6d7876", 0), "rgba(109, 120, 118, 0)")
})

test("colourBlock defines every variable the theme uses", () => {
  const css = T.colourBlock(palette, true)
  for (const v of ["text-0", "text-1", "text-2", "text-3", "text-4", "text-5", "bg-1", "bg-2", "bg-3", "bg-4",
    "hover", "active", "active-2", "message-hover", "accent-1", "accent-5", "accent-new", "border", "border-light", "button-border"])
    assert.ok(css.includes(`--${v}:`), `missing --${v}`)
  for (const hue of ["red", "green", "blue", "yellow", "purple"])
    for (let n = 1; n <= 5; n++) assert.ok(css.includes(`--${hue}-${n}: #`), `missing --${hue}-${n}`)
  assert.ok(!/NaN|undefined/.test(css))
})

test("shades get darker from 1 to 5", () => {
  const css = T.colourBlock(palette, true)
  for (const hue of ["red", "green", "blue", "yellow", "purple"]) {
    const ls = [1, 2, 3, 4, 5].map(n => lightness(css.match(new RegExp(`--${hue}-${n}: (#[0-9a-f]{6})`))[1]))
    for (let i = 1; i < ls.length; i++) assert.ok(ls[i] < ls[i - 1], `${hue}-${i + 1} is not darker`)
  }
})

test("dark accent inputs still give readable accents", () => {
  const css = T.colourBlock({ ...palette, primary: "#0a1a19", error: "#200000" }, true)
  assert.ok(lightness(css.match(/--blue-1: (#[0-9a-f]{6})/)[1]) >= T.MIN_LIGHTNESS - 0.01)
  assert.ok(lightness(css.match(/--red-1: (#[0-9a-f]{6})/)[1]) >= T.MIN_LIGHTNESS - 0.01)
})

test("status colours are Discord's own unless themed", () => {
  const fixed = T.colourBlock(palette, true)
  assert.ok(fixed.includes("--online: #43a25a;"))
  assert.ok(fixed.includes("--dnd: #d83a42;"))
  assert.ok(fixed.includes("--idle: #ca9654;"))
  assert.ok(fixed.includes("--streaming: #593695;"))
  assert.ok(fixed.includes("--offline: #83838b;"))
  const themed = T.colourBlock(palette, false)
  assert.ok(themed.includes("--online: var(--green-2);"))
  assert.ok(themed.includes("--dnd: var(--red-2);"))
})

test("build keeps the head and replaces everything after the marker", () => {
  const base = baseCss + T.MARKER + "\n:root { --old: 1; }\n"
  const out = T.build(base, palette, true)
  assert.ok(out.startsWith(base.slice(0, base.indexOf(T.MARKER))))
  assert.ok(!out.includes("--old: 1"))
  assert.equal(out.split(T.MARKER).length, 2)
})

test("build appends the colours when the base has no marker", () => {
  const out = T.build(baseCss, palette, true)
  assert.equal(out.split(T.MARKER).length, 2)
  assert.ok(out.includes("--bg-4: #131b1a;"))
})

test("build syncs --bg-floating with the darkest surface", () => {
  const out = T.build(baseCss, { ...palette, surfaceContainerLowest: "#010203" }, true)
  assert.ok(out.includes("--bg-floating: #010203;"))
})

test("build is idempotent", () => {
  const once = T.build(baseCss, palette, true)
  assert.equal(T.build(once, palette, true), once)
})

test("build follows palette changes", () => {
  const a = T.build(baseCss, palette, true)
  const b = T.build(baseCss, { ...palette, primary: "#d0bcff" }, true)
  assert.notEqual(a, b)
  assert.ok(b.includes("--blue-1: #d0bcff;"))
})

test("every client option in metadata.json has its own folder", () => {
  const setting = metadata.settings.find(s => s.id === "client")
  assert.ok(setting.options.includes(setting.default))
  const seen = new Set()
  for (const option of setting.options) {
    assert.ok(Object.hasOwn(T.CLIENT_FOLDERS, option), `no folder for "${option}"`)
    seen.add(T.clientFolder(option, "/home/u", "/home/u/.config"))
  }
  assert.equal(seen.size, setting.options.length)
  assert.deepEqual(Object.keys(T.CLIENT_FOLDERS).sort(), [...setting.options].sort())
})

test("clientFolder resolves each client", () => {
  const f = c => T.clientFolder(c, "/home/u", "/home/u/.config")
  assert.equal(f("Vesktop"), "/home/u/.config/vesktop/themes")
  assert.equal(f("Flatpak"), "/home/u/.var/app/dev.vencord.Vesktop/config/vesktop/themes")
  assert.equal(f("Vencord"), "/home/u/.config/Vencord/themes")
  assert.equal(f("Equibop"), "/home/u/.config/equibop/themes")
})

test("clientFolder honours a custom config home and falls back to Vesktop", () => {
  assert.equal(T.clientFolder("Vencord", "/home/u", "/cfg"), "/cfg/Vencord/themes")
  assert.equal(T.clientFolder("something else", "/home/u", "/cfg"), "/cfg/vesktop/themes")
  assert.equal(T.clientFolder("constructor", "/home/u", "/cfg"), "/cfg/vesktop/themes")
  assert.equal(T.clientFolder("", "/home/u", "/cfg"), "/cfg/vesktop/themes")
})
