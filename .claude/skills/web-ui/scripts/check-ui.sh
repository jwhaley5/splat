#!/bin/sh
# Static checks for web/src: the UI traps that have bitten this project (see ../SKILL.md, "Known traps").
# Heuristic greps, not a linter: each hit is either fixed or explained in a comment at the site.
# To accept a hit, put a comment containing `ui-ok: <reason>` on the line just above it.
# Usage, from the repo root: sh .claude/skills/web-ui/scripts/check-ui.sh
cd "$(dirname "$0")/../../../.." || exit 2
SRC=web/src
hits=0

# Drops file:line:text hits whose previous line carries a `ui-ok:` comment.
exempt() {
    while IFS= read -r hit; do
        file=${hit%%:*}
        rest=${hit#*:}
        line=${rest%%:*}
        case $line in
            '' | *[!0-9]*) printf '%s\n' "$hit"; continue ;;
        esac
        if [ "$line" -gt 1 ] && sed -n "$((line - 1))p" "$file" | grep -q 'ui-ok:'; then
            continue
        fi
        printf '%s\n' "$hit"
    done
}

report() {
    # $1 title, $2 grep output
    found=$(printf '%s\n' "$2" | grep -v '^$' | exempt)
    if [ -n "$found" ]; then
        printf '\n== %s\n%s\n' "$1" "$found"
        hits=$((hits + 1))
    fi
}

report "<figure> in a file that uses daisyUI cards (daisyUI makes it a flex row; use <div> unless it is the card's top image)" \
    "$(grep -ln 'card' $SRC --include='*.tsx' -r | xargs grep -n '<figure\|<figcaption' 2>/dev/null)"

report "daisyUI tooltip (absolute + opacity:0 still widens the page; use the Info pattern or tooltip-start/-end and re-check overflow)" \
    "$(grep -rn --include='*.tsx' 'data-tip=\|"tooltip \|tooltip-content' $SRC)"

report "Raw palette colours or hex in classes (use semantic tokens: base-*, primary, warning, ...)" \
    "$(grep -rnE --include='*.tsx' '(bg|text|border|fill|stroke|ring|outline)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3}|#[0-9a-fA-F]{3,8}\b' $SRC)"

# Per file, so the exemption is file-wide: a comment containing `ui-ok: btn-primary` anywhere in the file.
report "More than one btn-primary in a file (one primary action per view)" \
    "$(grep -rLZ --include='*.tsx' 'ui-ok: btn-primary' $SRC | xargs -0 grep -c 'btn-primary' 2>/dev/null | awk -F: '$2 > 1 { print $1 ": " $2 " uses" }')"

report "flex-1 without min-w-0 on the same element (long text can widen the layout)" \
    "$(grep -rn --include='*.tsx' 'flex-1' $SRC | grep -v 'min-w-0')"

report "Fixed pixel widths in classes (w-[NNNpx]) that can overflow small screens" \
    "$(grep -rnE --include='*.tsx' '\b(min-)?w-\[[0-9]{3,}px\]' $SRC)"

report "Important overrides (!), allowed only when specificity leaves no other way" \
    "$(grep -rnE --include='*.tsx' 'className="[^"]*[a-z0-9]!( |")' $SRC)"

report "tailwind.config.js (Tailwind 4 is configured in CSS)" \
    "$(ls web/tailwind.config.* 2>/dev/null)"

if [ "$hits" -eq 0 ]; then
    echo "check-ui: no hits"
else
    printf '\ncheck-ui: %s check(s) with hits\n' "$hits"
    exit 1
fi
