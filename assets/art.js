/*
 * Cover a Day: drawings.
 *
 * The sample animals have no photos, so each one gets a small drawn face
 * built from a few choices (species, coat colour, ears, markings). Nothing
 * is downloaded: every picture on the site is made here as inline SVG.
 */
(function (root) {
  "use strict";

  var INK = "#1C2152";
  var TINTS = ["#DCE3FB", "#FBE7A6", "#CDEBDD", "#F8D3DE", "#E3DCF8"];

  function hash(str) {
    var h = 2166136261;
    str = String(str);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function rgb(hex) {
    var n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function lum(hex) {
    var c = rgb(hex);
    return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  }

  // amount < 0 darkens, amount > 0 lightens
  function shade(hex, amount) {
    var c = rgb(hex), t = amount < 0 ? 0 : 255, a = Math.abs(amount), out = "#";
    for (var i = 0; i < 3; i++) {
      var v = Math.round(c[i] + (t - c[i]) * a).toString(16);
      out += v.length < 2 ? "0" + v : v;
    }
    return out;
  }

  function mirror(d, fill) {
    return '<path d="' + d + '" fill="' + fill + '"/>' +
           '<path d="' + d + '" fill="' + fill + '" transform="translate(120 0) scale(-1 1)"/>';
  }

  function dog(look) {
    var base = look.base, dark = lum(base) < 0.3;
    var line = dark ? "#F7F3E8" : INK;
    var ear = shade(base, dark ? 0.16 : -0.22);
    var muzzle = look.pattern === "muzzle" && look.patch ? look.patch : shade(base, dark ? 0.2 : 0.32);
    var s = "";
    if (look.ears === "up") s += mirror("M29 54 L27 18 Q27 11 33 15 L57 33 Z", ear);
    s += '<path d="M60 26 C83 26 97 42 97 63 C97 86 81 101 60 101 C39 101 23 86 23 63 C23 42 37 26 60 26 Z" fill="' + base + '"/>';
    if (look.pattern === "patch" && look.patch) {
      s += '<path d="M60 26 C76 26 90 34 95 48 C92 62 80 70 70 66 C62 62 60 50 60 40 Z" fill="' + look.patch + '"/>';
    }
    if (look.ears !== "up") s += mirror("M41 29 C25 26 12 42 13 63 C14 79 23 88 30 80 C36 72 34 53 45 41 Z", ear);
    s += '<ellipse cx="60" cy="80" rx="19" ry="15.5" fill="' + muzzle + '"/>';
    if (dark) {
      s += '<circle cx="46" cy="60" r="5.4" fill="#FFFFFF"/><circle cx="74" cy="60" r="5.4" fill="#FFFFFF"/>' +
           '<circle cx="46.6" cy="60.6" r="3.2" fill="' + INK + '"/><circle cx="73.4" cy="60.6" r="3.2" fill="' + INK + '"/>';
    } else {
      s += '<circle cx="46" cy="60" r="4.4" fill="' + INK + '"/><circle cx="74" cy="60" r="4.4" fill="' + INK + '"/>' +
           '<circle cx="47.5" cy="58.4" r="1.4" fill="#FFFFFF"/><circle cx="75.5" cy="58.4" r="1.4" fill="#FFFFFF"/>';
    }
    s += '<path d="M52.5 73.5 Q60 69 67.5 73.5 Q66.5 80.5 60 81.5 Q53.5 80.5 52.5 73.5 Z" fill="' + INK + '"/>';
    s += '<path d="M60 81.5 V86 M60 86 Q54 92.5 48 87.5 M60 86 Q66 92.5 72 87.5" stroke="' + INK +
         '" stroke-width="2.4" fill="none" stroke-linecap="round"/>';
    return s;
  }

  function cat(look) {
    var base = look.base, dark = lum(base) < 0.3;
    var line = dark ? "#F7F3E8" : INK;
    var stripe = shade(base, dark ? 0.22 : -0.28);
    var s = "";
    s += mirror("M25 56 L24 15 Q24 9 30 13 L57 33 Z", base);
    s += mirror("M31 45 L30.5 24 L46 35 Z", "#F2A3B3");
    s += '<path d="M60 30 C86 30 101 46 101 66 C101 88 83 101 60 101 C37 101 19 88 19 66 C19 46 34 30 60 30 Z" fill="' + base + '"/>';
    if (look.pattern === "patch" && look.patch) {
      s += '<path d="M60 30 C40 30 22 44 20 64 C30 71 45 67 51 57 C56 49 59 40 60 30 Z" fill="' + look.patch + '"/>';
    }
    if (look.pattern === "muzzle" && look.patch) {
      s += '<path d="M60 60 C73 60 84 71 84 84 C84 95 73 101 60 101 C47 101 36 95 36 84 C36 71 47 60 60 60 Z" fill="' + look.patch + '"/>';
    }
    if (look.pattern === "tabby") {
      s += '<path d="M60 32 V46 M49.5 34 L52 46 M70.5 34 L68 46 M21 62 H31 M22 72 H32 M99 62 H89 M98 72 H88" stroke="' + stripe +
           '" stroke-width="3.6" fill="none" stroke-linecap="round"/>';
      if (look.patch) s += '<path d="M60 64 C70 64 79 72 79 83 C79 93 70 99 60 99 C50 99 41 93 41 83 C41 72 50 64 60 64 Z" fill="' + look.patch + '"/>';
    }
    var iris = dark ? "#F6C21C" : "#8FCB6B";
    s += '<ellipse cx="45" cy="62" rx="6" ry="6.6" fill="' + iris + '" stroke="' + INK + '" stroke-width="1.6"/>' +
         '<ellipse cx="75" cy="62" rx="6" ry="6.6" fill="' + iris + '" stroke="' + INK + '" stroke-width="1.6"/>' +
         '<ellipse cx="45" cy="62" rx="2" ry="5" fill="' + INK + '"/><ellipse cx="75" cy="62" rx="2" ry="5" fill="' + INK + '"/>';
    s += '<path d="M55.5 73 H64.5 L60 78.5 Z" fill="#E98BA0" stroke="#E98BA0" stroke-width="1.5" stroke-linejoin="round"/>';
    var lower = (look.pattern === "muzzle" || look.pattern === "tabby") && look.patch ? (lum(look.patch) < 0.3 ? "#F7F3E8" : INK) : line;
    s += '<path d="M60 79 V81.5 M60 81.5 Q55 86.5 50.5 82.5 M60 81.5 Q65 86.5 69.5 82.5" stroke="' + lower +
         '" stroke-width="2.2" fill="none" stroke-linecap="round"/>';
    s += '<path d="M37 79 L17 75 M37 83.5 L17 86 M83 79 L103 75 M83 83.5 L103 86" stroke="' + line +
         '" stroke-width="1.6" fill="none" stroke-linecap="round" opacity="0.75"/>';
    return s;
  }

  // look: { species: "dog" | "cat", base, patch, ears: "up" | "down", pattern }
  // opts: { seed, count, label, home }
  function avatar(look, opts) {
    opts = opts || {};
    look = look || {};
    var safe = {
      species: look.species === "cat" ? "cat" : "dog",
      base: /^#[0-9a-fA-F]{6}$/.test(look.base || "") ? look.base : "#8C5A3A",
      patch: /^#[0-9a-fA-F]{6}$/.test(look.patch || "") ? look.patch : null,
      ears: look.ears === "up" ? "up" : "down",
      pattern: ["plain", "muzzle", "patch", "tabby"].indexOf(look.pattern) >= 0 ? look.pattern : "plain"
    };
    var tint = TINTS[hash(opts.seed || "x") % TINTS.length];
    // a pale coat needs a darker ground to stand out
    if (lum(safe.base) > 0.82 && (tint === "#FBE7A6" || tint === "#F8D3DE")) tint = "#DCE3FB";
    var count = Math.max(1, Math.floor(Number(opts.count) || 1));
    var s = '<svg xmlns="http://www.w3.org/2000/svg" class="avatar" viewBox="0 0 120 120" focusable="false" ' +
      (opts.label ? 'role="img" aria-label="' + escAttr(opts.label) + '"' : 'aria-hidden="true"') + '>';
    s += '<rect width="120" height="120" rx="28" fill="' + tint + '"/>';
    s += safe.species === "cat" ? cat(safe) : dog(safe);
    if (count > 1) {
      s += '<circle cx="97" cy="23" r="16" fill="#F6C21C" stroke="' + INK + '" stroke-width="2.5"/>' +
           '<text x="97" y="29" text-anchor="middle" font-size="17" font-weight="700" fill="' + INK +
           '" font-family="Bahnschrift, \'DIN Alternate\', \'Arial Narrow\', sans-serif">\u00d7' + count + '</text>';
    }
    if (opts.home) {
      s += '<circle cx="97" cy="97" r="16" fill="#0B7F58" stroke="#FFFFFF" stroke-width="2.5"/>' +
           '<path d="M88 98 L97 89.5 L106 98 M91 96.5 V104.5 H103 V96.5" stroke="#FFFFFF" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    return s + "</svg>";
  }

  function escAttr(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // A drawn face for an animal a rescuer has just listed, from the same
  // fields the model reads.
  var COAT_BY_CODE = { 1: "#2A2C45", 2: "#8C5A3A", 3: "#D8A23F", 4: "#E6C36A", 5: "#EFD9AE", 6: "#8B91A8", 7: "#FBF8F0" };

  function lookFromInput(input, seed) {
    var h = hash(String(seed) + "|" + (input.Breed1 || 0));
    var species = Number(input.Type) === 2 ? "cat" : "dog";
    var base = COAT_BY_CODE[Number(input.Color1)] || "#B07A4E";
    var many = Number(input.ColorCount) > 1;
    var patch = many ? (lum(base) > 0.7 ? "#8C5A3A" : "#FBF8F0") : null;
    var patterns = species === "cat" ? ["muzzle", "tabby", "patch"] : ["muzzle", "patch"];
    return {
      species: species, base: base, patch: patch,
      ears: species === "cat" ? "up" : (h % 3 === 0 ? "up" : "down"),
      pattern: many ? patterns[h % patterns.length] : (species === "cat" && h % 4 === 0 ? "tabby" : "plain")
    };
  }

  var ICONS = {
    animals: '<path d="M12 21c-3.3 0-6-1.9-6-4.6 0-2.4 2.6-5.4 6-5.4s6 3 6 5.4c0 2.700-2.700 4.600-6 4.600z"/><circle cx="5" cy="10" r="2.200"/><circle cx="9.300" cy="5.500" r="2.200"/><circle cx="14.700" cy="5.500" r="2.200"/><circle cx="19" cy="10" r="2.200"/>',
    days: '<rect x="3.500" y="5" width="17" height="15.500" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.500 10h17M8 2.800v4M16 2.800v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="8.500" cy="14.800" r="1.600"/><circle cx="12.800" cy="14.800" r="1.600"/>',
    rescuer: '<path d="M3.500 11.500 12 4l8.500 7.500M6 9.800V20h12V9.800" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17.200c-2.400-1.600-3.400-2.800-3.400-4.200a1.900 1.900 0 0 1 3.400-1.100 1.900 1.900 0 0 1 3.400 1.100c0 1.400-1 2.600-3.400 4.200z"/>',
    numbers: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
    clock: '<circle cx="12" cy="12" r="8.500" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.500V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    bowl: '<path d="M3 11h18c0 4.600-3.600 8-9 8s-9-3.400-9-8z"/><path d="M8.500 7.500c0-1.200 1-1.500 1-2.700M12.500 7.500c0-1.200 1-1.500 1-2.700" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/>',
    close: '<path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
    back: '<path d="M14.500 5 8 12l6.500 7" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
    home: '<path d="M3.500 11.500 12 4l8.500 7.500M6 9.800V20h12V9.800" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
    check: '<path d="M5 12.500l4.500 4.500L19 7.500" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>',
    paw: '<ellipse cx="12" cy="15.800" rx="5.200" ry="4.200"/><circle cx="5.600" cy="10.200" r="2.300"/><circle cx="9.800" cy="6.200" r="2.300"/><circle cx="14.200" cy="6.200" r="2.300"/><circle cx="18.400" cy="10.200" r="2.300"/>'
  };

  function icon(name, cls) {
    return '<svg class="icon' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">' + (ICONS[name] || "") + "</svg>";
  }

  var api = { avatar: avatar, lookFromInput: lookFromInput, icon: icon, hash: hash, lum: lum, shade: shade, TINTS: TINTS };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.UHArt = api;
})(typeof self !== "undefined" ? self : this);
