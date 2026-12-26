# kongKoi, step 1: an ape-child MakeHuman body (CC0) through the shared generator hgen.py -> <work>/kongKoi_gen.npz
#   BLENDER_USER_RESOURCES=<MPFB data> blender -b -P kongKoi_gen.py -- <work dir> kongKoi 2
import sys, os, runpy
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import hspecs
lr = hspecs.lr
hspecs.SPECS['kongKoi'] = {
    'phen': {'gender': 0.55, 'age': 0.17, 'muscle': 0.55, 'weight': 0.05, 'height': 0.45, 'proportions': 0.2, 'race': {'asian': 0.55, 'african': 0.45, 'caucasian': 0.0}},
    'targets': [('head/head-fat-decr', 0.9), ('neck/measure-neck-circ-decr', 0.4), ('nose/nose-volume-decr', 0.8), ('nose/nose-scale-depth-decr', 0.8), ('mouth/mouth-scale-horiz-decr', 1.0), ('chin/chin-prominent-decr', 0.8), ('chin/chin-width-decr', 0.6),
                ('torso/measure-waist-circ-decr', 0.6), ('torso/torso-muscle-pectoral-decr', 0.8)]
               + lr('cheek/{s}-cheek-volume-decr', 1.0) + lr('cheek/{s}-cheek-inner-decr', 0.6) + lr('cheek/{s}-cheek-bones-incr', 0.6)
               + lr('eyes/{s}-eye-scale-incr', 1.0) + lr('eyes/{s}-eye-height2-incr', 1.0) + lr('eyes/{s}-eye-height1-incr', 0.8) + lr('ears/{s}-ear-scale-incr', 0.3),
    'proxies': {'eyebrows': None, 'eyelashes': None, 'teeth': None},
}
# the human brow, lids and nose root that show through the weretiger's face (sueaSaming_sculpt.py blends them in)
hspecs.SPECS['sueaFace'] = {
    'phen': {'gender': 0.95, 'age': 0.86, 'muscle': 0.55, 'weight': 0.25, 'height': 0.5, 'proportions': 0.4, 'race': {'asian': 0.85, 'african': 0.15, 'caucasian': 0.0}},
    'targets': [('head/head-fat-decr', 0.8), ('forehead/forehead-temple-decr', 0.6), ('head/head-age-incr', 0.7)] + lr('eyes/{s}-eye-bag-incr', 0.8) + lr('eyes/{s}-eye-bag-out', 0.4) + lr('eyes/{s}-eye-scale-incr', 0.4) + lr('eyes/{s}-eye-height2-incr', 0.35) + lr('cheek/{s}-cheek-bones-incr', 0.5),
    'proxies': {'eyebrows': None, 'eyelashes': None, 'teeth': None, 'tongue': None},
}
runpy.run_path(os.path.join(HERE, 'hgen.py'), run_name='__main__')
