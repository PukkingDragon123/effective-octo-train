# Who they are: MakeHuman macros + detail targets for the four human-form monsters.
# (targets are MakeHuman CC0 target names, faceunits/* the CC0 ARKit face units pack)
def lr(name, v):
    return [(name.replace('{s}', s), v) for s in 'lr']


SPECS = {
    # 5.5 m tall starved giant (modelled at human scale 1.70 m, scaled in hbuild.py): long skull, sunken face
    'pret': {
        'phen': {'gender': 0.86, 'age': 0.93, 'muscle': 0.30, 'weight': 0.0, 'height': 0.72, 'proportions': 0.35, 'race': {'asian': 0.75, 'african': 0.25, 'caucasian': 0.0}},
        'targets': [
            ('head/head-scale-vert-incr', 0.55), ('head/head-scale-horiz-decr', 0.35), ('head/head-fat-decr', 1.0), ('head/head-back-scale-depth-incr', 0.4),
            ('neck/neck-scale-vert-incr', 1.0), ('neck/measure-neck-circ-decr', 0.8), ('neck/neck-trans-forward', 0.5),
            ('mouth/mouth-scale-horiz-decr', 0.9), ('mouth/mouth-trans-in', 0.2), ('chin/chin-height-decr', 0.75), ('chin/chin-width-decr', 0.7), ('chin/chin-bones-decr', 0.5), ('chin/chin-prominent-decr', 0.3),
            ('nose/nose-scale-horiz-decr', 0.35), ('nose/nose-volume-decr', 0.6), ('nose/nose-point-down', 0.4), ('forehead/forehead-scale-vert-incr', 0.5),
            ('torso/torso-scale-vert-incr', 0.35), ('torso/measure-waist-circ-decr', 0.9), ('torso/torso-muscle-pectoral-decr', 1.0), ('torso/torso-muscle-dorsi-decr', 1.0),
        ] + lr('{s}-hand-scale-incr', 0.0) + lr('cheek/{s}-cheek-volume-decr', 1.0) + lr('cheek/{s}-cheek-inner-decr', 0.8) + lr('cheek/{s}-cheek-bones-incr', 0.7)
          + lr('eyes/{s}-eye-scale-incr', 0.75) + lr('eyes/{s}-eye-height2-incr', 0.8) + lr('eyes/{s}-eye-height1-incr', 0.4) + lr('eyes/{s}-eye-push1-in', 0.4) + lr('ears/{s}-ear-scale-incr', 0.35),
        'proxies': {'eyebrows': None},
    },
    # the woman's head of the krasue: 24, beautiful, a little too thin
    'krasue': {
        'phen': {'gender': 0.03, 'age': 0.47, 'muscle': 0.42, 'weight': 0.40, 'height': 0.45, 'proportions': 0.75, 'race': {'asian': 0.86, 'african': 0.08, 'caucasian': 0.06}},
        'targets': [
            ('head/head-oval', 0.45), ('head/head-scale-horiz-decr', 0.22), ('head/head-scale-vert-decr', 0.12), ('chin/chin-width-decr', 0.35), ('chin/chin-prominent-incr', 0.15), ('chin/chin-triangle', 0.35),
            ('mouth/mouth-scale-vert-decr', 0.35), ('mouth/mouth-lowerlip-volume-incr', 0.12), ('mouth/mouth-cupidsbow-incr', 0.55), ('mouth/mouth-scale-horiz-incr', 0.08), ('mouth/mouth-trans-in', 0.25),
            ('nose/nose-scale-horiz-decr', 0.35), ('nose/nose-point-width-decr', 0.35), ('nose/nose-hump-decr', 0.2), ('nose/nose-width1-decr', 0.2), ('nose/nose-point-up', 0.2),
            ('neck/neck-scale-vert-incr', 0.5), ('forehead/forehead-scale-vert-decr', 0.35),
        ] + lr('eyes/{s}-eye-scale-incr', 0.55) + lr('eyes/{s}-eye-corner2-up', 0.35) + lr('eyes/{s}-eye-height2-incr', 0.25) + lr('eyes/{s}-eye-epicanthus-in', 0.2)
          + lr('cheek/{s}-cheek-bones-incr', 0.35) + lr('cheek/{s}-cheek-volume-decr', 0.35) + lr('cheek/{s}-cheek-inner-decr', 0.2),
    },
    # tall serene beauty, longer rounder face than the krasue, heavier lids, fuller cheeks
    'nangTani': {
        'phen': {'gender': 0.02, 'age': 0.49, 'muscle': 0.40, 'weight': 0.40, 'height': 0.80, 'proportions': 0.85, 'race': {'asian': 0.95, 'african': 0.05, 'caucasian': 0.0}},
        'targets': [
            ('head/head-oval', 0.7), ('head/head-scale-horiz-decr', 0.15), ('chin/chin-width-decr', 0.25), ('chin/chin-height-incr', 0.1),
            ('mouth/mouth-scale-vert-decr', 0.45), ('mouth/mouth-lowerlip-volume-incr', 0.10), ('mouth/mouth-cupidsbow-incr', 0.4), ('mouth/mouth-angles-up', 0.35), ('mouth/mouth-scale-horiz-incr', 0.15), ('mouth/mouth-trans-in', 0.3),
            ('nose/nose-scale-horiz-decr', 0.2), ('nose/nose-scale-vert-incr', 0.2), ('nose/nose-point-width-decr', 0.2), ('nose/nose-greek-incr', 0.15), ('nose/nose-width1-decr', 0.2),
            ('neck/neck-scale-vert-incr', 0.7), ('forehead/forehead-scale-vert-decr', 0.35), ('neck/measure-neck-circ-decr', 0.4), ('torso/measure-shoulder-dist-decr', 0.2),
        ] + lr('eyes/{s}-eye-scale-incr', 0.40) + lr('eyes/{s}-eye-corner2-up', 0.2) + lr('eyes/{s}-eye-eyefold-down', 0.4) + lr('eyes/{s}-eye-height2-decr', 0.15)
          + lr('cheek/{s}-cheek-bones-incr', 0.2) + lr('cheek/{s}-cheek-volume-incr', 0.12),
    },
    # 90, tiny, bent, toothless-looking black betel teeth, sagging skin
    'yaiSpeed': {
        'phen': {'gender': 0.08, 'age': 1.0, 'muscle': 0.22, 'weight': 0.24, 'height': 0.02, 'proportions': 0.2, 'race': {'asian': 0.95, 'african': 0.05, 'caucasian': 0.0}},
        'targets': [
            ('head/head-age-incr', 0.8), ('head/head-fat-decr', 0.5), ('head/head-square', 0.15), ('nose/nose-scale-horiz-incr', 0.15), ('nose/nose-point-down', 0.2), ('nose/nose-flaring-incr', 0.2), ('nose/nose-hump-decr', 0.4), ('nose/nose-scale-depth-decr', 0.35),
            ('mouth/mouth-trans-in', 0.4), ('mouth/mouth-upperlip-volume-decr', 0.6), ('mouth/mouth-lowerlip-volume-decr', 0.4), ('mouth/mouth-scale-horiz-incr', 0.5), ('mouth/mouth-angles-down', 0.3), ('mouth/mouth-laugh-lines-in', 0.6),
            ('chin/chin-prominent-incr', 0.5), ('chin/chin-jaw-drop-incr', 0.4), ('neck/neck-double-incr', 0.3), ('neck/measure-neck-circ-decr', 0.5), ('forehead/forehead-scale-vert-incr', 0.15),
        ] + lr('eyes/{s}-eye-bag-incr', 0.6) + lr('eyes/{s}-eye-eyefold-down', 0.25) + lr('eyes/{s}-eye-scale-incr', 0.35) + lr('eyes/{s}-eye-height2-incr', 0.4) + lr('eyes/{s}-eye-corner2-down', 0.4) + lr('cheek/{s}-cheek-volume-decr', 0.9) + lr('cheek/{s}-cheek-bones-incr', 0.6) + lr('ears/{s}-ear-scale-incr', 0.5) + lr('ears/{s}-ear-lobe-incr', 0.6),
    },
}
