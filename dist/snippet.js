const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Fragmento corto del texto alrededor de la primera palabra buscada (sin saltos de línea). */
export function snippet(text, words, size = 140) {
    const flat = text.replace(/\s+/g, ' ').trim();
    // fold puede cambiar la longitud (p. ej. «ß»): se busca sobre el texto plegado carácter a carácter.
    const folded = [...flat].map((c) => fold(c)[0] ?? c).join('');
    let at = -1;
    for (const w of words) {
        const k = folded.indexOf(fold(w));
        if (k >= 0 && (at < 0 || k < at))
            at = k;
    }
    if (flat.length <= size)
        return flat;
    const from = Math.max(0, Math.min(at < 0 ? 0 : at - 40, flat.length - size));
    return (from > 0 ? '…' : '') + flat.slice(from, from + size).trim() + (from + size < flat.length ? '…' : '');
}
