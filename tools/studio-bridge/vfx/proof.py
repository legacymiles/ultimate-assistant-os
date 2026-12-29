# ---------------------------------------------------------------------------
# What each effect is really built on, read from its own code.
#
# "It supports 3D tracking" is only true when the function that draws the
# picture asks the tracker. So this walks every effect's source, and the source
# of every function of ours it calls, and writes down which measurements it
# reaches. `compositor.py --list` puts that in registry.json, and the studio's
# technique library is tested against it: a technique may not name a capability
# its effects never touch.
# ---------------------------------------------------------------------------
import inspect
import re

# capability -> a call that cannot be made without using it
CALLS = {
    "cut-out": r"\bS\.mask\(|\bS\._m\b|\bS\.box\(|\bS\.cen\(|\bS\.contour\(|\bc\.get\(key\)|c\[\"m[ab]\"\]|room\(c, \"m|c\.get\(\"m[ab]",
    "camera-direction": r"\bc\.get\(\"g[ab]\"\)",
    "scene-lock": r"\bS\.cam\(|cam=S\.cam",
    "camera-solve": r"\bS\.space\(\)|\bsp\.project\(|\bsp\.lift\(",
    "planar-track": r"\bS\._flat\b",
    "point-track": r"\bspace\.follow\(",
    "joint-track": r"\bspace\.body\(",
    "face-find": r"\bS\.faces\(",
    "depth-map": r"\bspace\.distance\(|\bspace\.normals\(",
    "surface-light": r"\bspace\.normals\(",
    "floor-plane": r"\bS\._floor\b",
    "clean-plate": r"\bclean_plate\(|\bS\.cam\(c\.t, i\)",
    "inpaint": r"\bnets\.fill_in\(|\bcv2\.inpaint\(",
    "scene-light": r"\bS\.light\(|plates\.lit\(|solid\.environment\(",
    "motion-read": r"\bS\.vel\(|\bspace\.moves\(|DISOpticalFlow|calcOpticalFlow",
    "fluid": r"\bFluid\(",
    "particles": r"\bParticles\(|\bparticles?\(",
    "solid-3d": r"\bsolid\.draw\(",
    "second-shot": r"\bS\.others\b|def \w+\(A, B, p",
    "film-element": r"\bplates\.(frame|lay|has)\(|\bplate_image\(",
    "re-time": r"\bS\.set_time\(",
}


def _ours(mods):
    return {n: f for m in mods for n, f in vars(m).items() if inspect.isfunction(f) and f.__module__ in {x.__name__ for x in mods}}


def of(fn, mods):
    """Every capability the effect's own code reaches, through any helper of ours."""
    names, seen, todo, text = _ours(mods), set(), [fn], ""
    while todo:
        f = todo.pop()
        if f in seen:
            continue
        seen.add(f)
        src = re.sub(r'"""[\s\S]*?"""|#[^\n]*', "", inspect.getsource(f))
        text += "\n" + src
        for n in set(re.findall(r"\b([a-z_]\w*)\s*\(", src)) | set(re.findall(r"\bmap\((\w+)", src)):
            g = names.get(n)
            if g is not None and g not in seen:
                todo.append(g)
    return sorted(k for k, r in CALLS.items() if re.search(r, text))
