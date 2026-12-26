Scanned hands -> public/assets/characters/hands/
HAND_WORK is a scratch folder with:
  dl/    the source GLB, named by its Sketchfab id: "hand" by kevinruiz (CC BY 4.0),
         https://sketchfab.com/3d-models/a43c9c9059b24e2aa4af08d1a76f0916
  skin/  s2n.png, s2c.png: normal and colour maps of Skin Human 002 (CC0), https://3dtextures.me/2019/01/24/skin-human-002/
  py/    pip install --target py trimesh embreex   (numpy, scipy and Pillow come from the system)
Run: HAND_WORK=... python3 fit.py; python3 bake.py 2048; python3 export.py
