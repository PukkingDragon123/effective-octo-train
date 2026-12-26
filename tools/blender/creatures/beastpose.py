# Pose solver shared by the Blender export (beastlib.BPoser) and the quick numpy previews: poses are written in rest-world space.
# bones: [(name, parent, head, tail, up)] in Blender axes (Z up, creature faces +Y, its right is +X).
import math
import numpy as np
from mathutils import Vector, Matrix, Quaternion, Euler


class Poser:
    """rot(bone, axis, angle) turns a bone about a world-space axis on top of its parent's motion; aim2 = two-bone IK; orient = absolute."""
    def __init__(self, bones):
        self.names = [b[0] for b in bones]; self.par = {b[0]: b[1] for b in bones}; self.head = {b[0]: Vector(b[2]) for b in bones}; self.tail = {b[0]: Vector(b[3]) for b in bones}; self.order = []
        kids = {}
        for n in self.names: kids.setdefault(self.par[n], []).append(n)
        def walk(n):
            self.order.append(n)
            for c in kids.get(n, []): walk(c)
        for n in kids[None]: walk(n)
        self.clear()

    def clear(self):
        self.R = {n: Quaternion() for n in self.names}; self.L = {n: Vector() for n in self.names}  # extra rotation / offset in rest-world axes

    def rot(self, n, axis, ang):
        self.R[n] = Quaternion(Vector(axis), ang) @ self.R[n]; return self

    def eul(self, n, x=0, y=0, z=0):
        self.R[n] = Euler((x, y, z), 'XYZ').to_quaternion() @ self.R[n]; return self

    def move(self, n, v):
        self.L[n] = self.L[n] + Vector(v); return self

    def solve(self):
        """deform matrices D (world): D[b] = D[parent] * T(head + offset) * R * T(-head)."""
        D = {}
        for n in self.order:
            h = self.head[n]; m = Matrix.Translation(h + self.L[n]) @ self.R[n].to_matrix().to_4x4() @ Matrix.Translation(-h)
            D[n] = D[self.par[n]] @ m if self.par[n] else m
        self.D = D; return D

    def pos(self, n, tail=False):
        return self.D[n] @ (self.tail[n] if tail else self.head[n])

    def aim2(self, a, b, end, target, pole):
        """two-bone IK in deform space: rotate a and b so the point `end` (rest-space, moved by b) reaches target; pole: world direction of the bend."""
        self.solve(); P = self.D[self.par[a]] if self.par[a] else Matrix(); Pi = P.inverted(); t = Pi @ Vector(target); pl = (Pi.to_3x3() @ Vector(pole)).normalized()
        A = self.head[a] + self.L[a]; B = self.head[b] + self.L[a]; E = Vector(end) + self.L[a]; l1 = (B - A).length; l2 = (E - B).length; d = t - A; L = min(max(d.length, abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9995); d = d.normalized()
        k = (l1 * l1 + L * L - l2 * l2) / (2 * L); h = math.sqrt(max(l1 * l1 - k * k, 0)); q = (pl - d * pl.dot(d)); q = q.normalized() if q.length > 1e-5 else d.orthogonal().normalized()
        J = A + d * k + q * h; T = A + d * L
        # frames keep the bend plane, so the limb never twists
        def frame(x, y):
            x = x.normalized(); z = x.cross(y).normalized(); yy = z.cross(x); return Matrix((x, yy, z)).transposed()
        rn = (B - A).cross(E - B); rn = rn.normalized() if rn.length > 1e-6 else (B - A).cross(pl).normalized()
        bn = (J - A).cross(T - J); bn = bn.normalized() if bn.length > 1e-6 else d.cross(q).normalized()
        def rotv(u, v, n0, n1):
            f0 = Matrix((u.normalized(), n0.cross(u.normalized()).normalized(), n0)).transposed(); f1 = Matrix((v.normalized(), n1.cross(v.normalized()).normalized(), n1)).transposed(); return f1 @ f0.transposed()
        if (J - A).cross(T - J).dot(d.cross(q)) < 0: pass
        R1 = rotv(B - A, J - A, rn, bn); R2 = rotv(E - B, T - J, rn, bn)
        self.R[a] = R1.to_quaternion(); self.R[b] = (R1.transposed() @ R2).to_quaternion(); self.solve(); return self

    def orient(self, n, world_rot):
        """make the bone's deform rotation equal world_rot (Quaternion, identity = as in the rest pose)."""
        self.solve(); p = self.D[self.par[n]].to_3x3().to_quaternion() if self.par[n] else Quaternion(); self.R[n] = p.inverted() @ world_rot; self.solve(); return self

    def sample(self, fn, t, secs):
        """deform matrices (names, 4, 4) of a pose function at phase t"""
        self.clear(); fn(self, t, t * secs); self.solve(); return np.array([np.array(self.D[n]) for n in self.names])
