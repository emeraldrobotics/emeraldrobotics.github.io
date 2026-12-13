"""
Bake the CAD into the pictures used by the loading screen.

The loading screen draws one binary digit per cell and colours it from these
frames, so ONE PIXEL OF THE ROBOT SHEET IS ONE DIGIT ON SCREEN. That is why it is
tiny, and why the whole performance is a few hundred KB where the CAD is 44 MB.

    blender -b --python scripts/bake-robot.py -- <robot.glb> <field.glb>

<robot.glb>  30450-decode-robot-telemark.glb from the telemark repo: the version
             of KG whose wheels and mechanisms are separate parts.
<field.glb>  the BIOBUZZ field assembly, for the real pollen and hive.

The performance (path, headings, when it intakes and shoots) lives in
src/boot/choreography.json, which the site reads too. Re-bake after editing it.
Everything measured here that the site needs is written to src/boot/baked.json.
"""
import json
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'public/assets')
LOGO = os.path.join(ASSETS, 'ehs-crest.png')
BOOT = os.path.join(HERE, '..', 'src/boot')
SHEET_OUT = os.path.join(ASSETS, 'boot/kg-run.webp')
PROPS_OUT = os.path.join(ASSETS, 'boot/props.webp')
PARKED_OUT = os.path.join(ASSETS, 'boot/kg-parked.webp')

with open(os.path.join(BOOT, 'choreography.json')) as f:
    SHOW = json.load(f)
COLS, ROWS, CELL_ASPECT = SHOW['cols'], SHOW['rows'], SHOW['cellAspect']
POLLEN = SHOW['pollen']
SHEET_COLS = 12

SUPERSAMPLE = 5
PARKED_SCALE = 4
HIVE_W, HIVE_H, HIVE_TILTS = 240, 160, 9
HIVE_VIEW = math.radians(142)   # looks into the mouth KG shoots at
HIVE_TIP_DEGREES = 54         # the seesaw's full travel, one cell up to the other
POLLEN_SIZE, POLLEN_TURNS = 48, 12
ELEVATION = math.radians(24)
LOGO_SPREAD = 0.11            # how far each logo colour bleeds into the gaps
LOGO_VIBRANCE = 1.75          # puts back the saturation that blending averages away
PLATE_LUMA = 0.6              # CAD brightness that shows the logo colour at full strength
COLOUR_STEPS, ALPHA_STEPS = 15, 5

PREFIX = 'telemark-cad-'
WHEELS = ['wheel-left-front', 'wheel-left-back', 'wheel-right-front', 'wheel-right-back']
INTAKE = ['intake-stage-1', 'intake-stage-2', 'intake-stage-3']
# Degrees per frame
INTAKE_SPEED, FLYWHEEL_SPEED = 30, 72
RECOIL_DEGREES, RECOIL_FRAMES = 3.5, 5
POLLEN_MASK = 0.06            # how different a pixel is with and without the pollen


def key_value(name, frame):
    keys = SHOW['keys']
    for a, b in zip(keys, keys[1:]):
        if frame <= b['f']:
            t = (frame - a['f']) / (b['f'] - a['f'])
            # same two curves as keyValue() in src/boot/performance.ts
            t = 1 - (1 - t) ** 2 if b.get('ease') == 'out' else t * t * (3 - 2 * t)
            return a[name] + (b[name] - a[name]) * t
    return keys[-1][name]


def recoil(frame):
    """The chassis rocks when a shot leaves, then settles."""
    total = 0.0
    for shot in POLLEN['shots']:
        since = frame - shot
        if 0 <= since < RECOIL_FRAMES:
            total += RECOIL_DEGREES * (1 - since / RECOIL_FRAMES) ** 2
    return total


def wheel_degrees(frame):
    """Wheels turn with distance driven and with pivoting, and stop when KG does."""
    x = [key_value('x', f) for f in range(frame + 1)]
    heading = [key_value('heading', f) for f in range(frame + 1)]
    return 900 * np.abs(np.diff(x)).sum() + 4 * np.abs(np.diff(heading)).sum()


def load_robot(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    parts, points = {}, []
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        co = np.empty(len(obj.data.vertices) * 3)
        obj.data.vertices.foreach_get('co', co)
        rest = obj.matrix_world.copy()
        m = np.array(rest)
        world = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        points.append(world)
        pivot = Vector((world.min(0) + world.max(0)) / 2)
        parts[obj.name.removeprefix(PREFIX)] = (obj, rest, pivot)
    missing = [n for n in ['chassis', *WHEELS, *INTAKE, 'flywheel', 'trigger'] if n not in parts]
    if missing:
        sys.exit(f'This model has no separate {", ".join(missing)}; see the docstring')
    return parts, np.concatenate(points)


def import_props(path):
    """The real pollen and the blue hive, lifted out of the field assembly."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    imported = [o for o in bpy.data.objects if o not in before]

    def meshes_under(prefix):
        roots = [o for o in imported if o.name.startswith(prefix)]
        return [m for root in roots for m in [root, *root.children_recursive] if m.type == 'MESH']

    hive = list(dict.fromkeys(meshes_under('am-5853-Blue')))
    ball = meshes_under('am-5851')[0]
    rest = {o: o.matrix_world.copy() for o in [*hive, ball]}
    for obj in imported:
        obj.hide_render = True
    for obj, matrix in rest.items():
        obj.parent = None
        obj.matrix_world = matrix
    return hive, ball


def bounds(objects):
    points = np.array([o.matrix_world @ Vector(c) for o in objects for c in o.bound_box])
    return Vector(points.min(0)), Vector(points.max(0))


def make_pollen(ball, count):
    """Copies of the pollen, re-centred so each can simply be placed and rolled."""
    low, high = bounds([ball])
    scale = POLLEN['radius'] * 2 / (high - low).x
    rest = Matrix.Scale(scale, 4) @ Matrix.Translation(-(low + high) / 2) @ ball.matrix_world
    copies = []
    for _ in range(count):
        copy = ball.copy()
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
    return copies, rest


def pollen_in_robot(frame, at, lane):
    """Where a pollen is inside KG: rolled in off the floor, then up the ramp under
    each roller in turn. None before it is touched and after it is in the hopper."""
    t = (frame - at) / POLLEN['intakeFrames']
    if not 0 <= t < 1:
        return None
    path = POLLEN['path']
    along = t * (len(path) - 1)
    i = int(along)
    y, z = (np.array(path[i]) * (1 - along + i) + np.array(path[i + 1]) * (along - i))
    return Vector((lane * (1 - 0.5 * t), y, z))


def part_angles(frame):
    """Every mechanism's angle. Parts that are off hold still, which also lets
    identical frames be baked once."""
    running = min(frame, POLLEN['intakes'][-1] + POLLEN['intakeFrames'])
    angles = {name: -INTAKE_SPEED * running for name in INTAKE}
    angles.update({name: -wheel_degrees(frame) for name in WHEELS})
    angles['flywheel'] = FLYWHEEL_SPEED * (frame % RECOIL_FRAMES) if recoil(frame) else 0
    angles['trigger'] = -9 * recoil(frame)
    return {name: round(angle % 360, 2) for name, angle in angles.items()}


def pose(parts, pollen, pollen_rest, frame, centre):
    """Put every part where it is at this frame. Returns what makes it unique."""
    angles = part_angles(frame)
    # KG's intake faces -Y, so heading 0 (intake to the right) is a quarter turn.
    body = (Matrix.Translation(centre)
            @ Matrix.Rotation(math.radians(key_value('heading', frame) + 90), 4, 'Z')
            @ Matrix.Rotation(math.radians(-recoil(frame)), 4, 'X')
            @ Matrix.Translation(-centre))
    for name, (obj, rest, pivot) in parts.items():
        turn = (Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(angles.get(name, 0)), 4, 'X')
                @ Matrix.Translation(-pivot))
        obj.matrix_world = body @ turn @ rest
    inside = []
    for obj, at, lane in zip(pollen, POLLEN['intakes'], POLLEN['lanes']):
        where = pollen_in_robot(frame, at, lane)
        obj.hide_render = where is None
        if where:
            roll = Matrix.Rotation(math.radians(-24 * (frame - at)), 4, 'X')
            obj.matrix_world = body @ Matrix.Translation(where) @ roll @ pollen_rest
            inside.append(obj)
    key = (round(key_value('heading', frame), 2), round(recoil(frame), 3),
           tuple(sorted(angles.items())), frame if inside else None)
    return key, inside


def setup_scene(points, centre):
    """Frame the camera on every heading at once, so no pose ever clips."""
    rel = points - np.array(centre)
    radius = np.hypot(rel[:, 0], rel[:, 1])
    up = rel[:, 2] * math.cos(ELEVATION)
    top = (up + radius * math.sin(ELEVATION)).max()
    bottom = (up - radius * math.sin(ELEVATION)).min()
    width = max(radius.max() * 2, (top - bottom) * COLS / (ROWS * CELL_ASPECT)) * 1.02

    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.view_settings.view_transform = 'Standard'
    shading = scene.display.shading
    shading.light, shading.color_type = 'STUDIO', 'TEXTURE'
    shading.show_cavity, shading.cavity_type = True, 'BOTH'
    shading.show_shadows, shading.shadow_intensity = True, 0.35
    scene.render.film_transparent = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type, cam.data.sensor_fit = 'ORTHO', 'HORIZONTAL'
    cam.data.ortho_scale = width
    toward = Vector((0, -math.cos(ELEVATION), math.sin(ELEVATION)))
    cam_up = Vector((0, math.sin(ELEVATION), math.cos(ELEVATION)))
    cam.location = centre + cam_up * (top + bottom) / 2 + toward * width * 2
    cam.rotation_euler = (-toward).to_track_quat('-Z', 'Y').to_euler()
    # what the site needs to place a point of the CAD on screen
    rig = {'width': width, 'centre': list(centre), 'lift': (top + bottom) / 2,
           'elevation': math.degrees(ELEVATION)}
    return scene, rig


def render(scene, width, height, pixel_aspect):
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.pixel_aspect_y = pixel_aspect
    scene.render.filepath = os.path.join(tempfile.gettempdir(), 'kg-frame.png')
    bpy.ops.render.render(write_still=True)
    return read_pixels(scene.render.filepath)


def read_pixels(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)


def save_webp(px, path, quality):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out = bpy.data.images.new('out', px.shape[1], px.shape[0], alpha=True)
    out.pixels.foreach_set(px.astype(np.float32).ravel())
    out.file_format = 'WEBP'
    out.save(filepath=path, quality=quality)
    print('BAKED', os.path.basename(path), px.shape, os.path.getsize(path) // 1024, 'KB')


def logo_gradient():
    """The crest's own colours, one per digit: blue at the left, ice at the upper
    right, green at the bottom. Sampled from the logo file, so re-baking after a
    logo change is all it takes to match it again."""
    logo = read_pixels(LOGO)[::4, ::4]
    h, w = logo.shape[:2]
    # solid ink only: skip soft edges and the dragon's dark line work
    ys, xs = np.nonzero((logo[..., 3] > 0.8) & (logo[..., :3].max(-1) > 0.7))
    ink = logo[ys, xs, :3]
    x, y = xs / (w - 1), ys / (h - 1)
    field = np.empty((ROWS, COLS, 3))
    for row in range(ROWS):
        for col in range(COLS):
            dist = (x - col / (COLS - 1)) ** 2 + (y - row / (ROWS - 1)) ** 2
            # offset by the nearest ink, so the empty corners still resolve
            weight = np.exp(-(dist - dist.min()) / (2 * LOGO_SPREAD ** 2))
            field[row, col] = weight @ ink / weight.sum()
    mean = field.mean(-1, keepdims=True)
    field = np.clip(mean + (field - mean) * LOGO_VIBRANCE, 0, 1)
    return field * np.clip(0.95 / field.max(-1, keepdims=True), 1, 1.25)


def paint(rgb, gradient):
    """Colour a render with the logo's gradient, using the CAD only for light."""
    shade = (rgb @ np.array([0.299, 0.587, 0.114]))[..., None] / PLATE_LUMA
    out = gradient * np.clip(0.1 + 0.9 * shade ** 0.8, 0, 1)
    return out + (1 - out) * np.clip(shade - 1, 0, 0.5)      # lit edges go towards white


def neutral(px):
    """Pollen and hive stay colourless: only the robot has colour."""
    luma = px[..., :3] @ np.array([0.299, 0.587, 0.114])
    return np.repeat(np.clip(0.12 + 1.35 * luma, 0, 1)[..., None], 3, -1)


def hive_tone(px):
    """The hive's coloured frame in white and its panels in shade, so that its
    shape still reads once it is made of digits."""
    frame = np.clip((px[..., 2] - px[..., 0] - 0.06) / 0.12, 0, 1)
    for axis in (0, 1):             # thick enough that no digit along it is skipped
        frame = np.maximum.reduce([np.roll(frame, shift, axis) for shift in (-1, 0, 1)])
    luma = px[..., :3] @ np.array([0.299, 0.587, 0.114])
    panels = np.clip(0.16 + (luma - 0.3) * 1.5, 0.1, 0.6)
    return np.repeat((panels * (1 - frame) + frame)[..., None], 3, -1)


def to_cells(px, gradient, pollen_mask):
    """Average each digit's block (alpha-weighted) down to one painted pixel."""
    s = SUPERSAMPLE
    fine = np.repeat(np.repeat(gradient, s, 0), s, 1)
    painted = np.where(pollen_mask[..., None], neutral(px), paint(px[..., :3], fine))
    blocks = np.concatenate([painted, px[..., 3:]], -1).reshape(ROWS, s, COLS, s, 4)
    alpha = blocks[..., 3:].sum((1, 3))
    rgb = (blocks[..., :3] * blocks[..., 3:]).sum((1, 3)) / np.maximum(alpha, 1e-6)
    # Fewer distinct values: invisible at one digit per pixel, and it more than
    # halves the lossless file. (Lossy WebP smears colour between digits.)
    rgb = np.round(rgb * COLOUR_STEPS) / COLOUR_STEPS
    coverage = np.round(alpha / (s * s) * ALPHA_STEPS) / ALPHA_STEPS
    return np.concatenate([rgb, coverage], -1) * (coverage > 0)


def stretch(grid, size, axis):
    """Linear resize along one axis."""
    at = np.linspace(0, grid.shape[axis] - 1, size)
    low = np.floor(at).astype(int)
    high = np.minimum(low + 1, grid.shape[axis] - 1)
    share = (at - low).reshape([-1 if i == axis else 1 for i in range(grid.ndim)])
    return np.take(grid, low, axis) * (1 - share) + np.take(grid, high, axis) * share


def bake_parked(scene, gradient):
    """The last pose again, sharp and with square pixels, for the homepage."""
    w, h = COLS * PARKED_SCALE, round(ROWS * CELL_ASPECT * PARKED_SCALE)
    px = render(scene, w, h, 1)
    smooth = stretch(stretch(gradient, h, 0), w, 1)      # blended, or each digit would show as a block
    save_webp(np.concatenate([paint(px[..., :3], smooth), px[..., 3:]], -1), PARKED_OUT, 90)


def bake_show(scene, parts, pollen, pollen_rest, centre, gradient):
    """Renders each distinct frame once. Returns which picture each frame uses."""
    seen, pictures, index = {}, [], []
    size = (COLS * SUPERSAMPLE, ROWS * SUPERSAMPLE, CELL_ASPECT)
    for frame in range(SHOW['end'] + 1):
        key, inside = pose(parts, pollen, pollen_rest, frame, centre)
        if key not in seen:
            px = render(scene, *size)
            mask = np.zeros(px.shape[:2], bool)
            if inside:
                for obj in inside:
                    obj.hide_render = True
                mask = np.abs(px - render(scene, *size)).max(-1) > POLLEN_MASK
            seen[key] = len(pictures)
            pictures.append(to_cells(px, gradient, mask))
        index.append(seen[key])
    save_webp(tile(pictures, SHEET_COLS), SHEET_OUT, 100)
    return index


def tile(pictures, cols):
    """Blender's pixel rows run bottom-up, so the first strip goes in last."""
    h, w = pictures[0].shape[:2]
    rows = math.ceil(len(pictures) / cols)
    sheet = np.zeros((h * rows, w * cols, 4), dtype=np.float32)
    for i, picture in enumerate(pictures):
        y, x = (rows - 1 - i // cols) * h, (i % cols) * w
        sheet[y:y + h, x:x + w] = picture
    return sheet


def aim(scene, centre, angle, elevation, width):
    toward = Vector((math.cos(angle) * math.cos(elevation), math.sin(angle) * math.cos(elevation),
                     math.sin(elevation)))
    scene.camera.location = centre + toward * 5
    scene.camera.rotation_euler = (-toward).to_track_quat('-Z', 'Y').to_euler()
    scene.camera.data.ortho_scale = width
    bpy.context.view_layer.update()


def bake_props(scene, hive, ball, pollen_rest):
    """The hive at each tilt of its seesaw, then a rolling pollen, on one sheet."""
    for obj in scene.objects:
        obj.hide_render = obj not in hive
    low, high = bounds(hive)
    pivot = (low + high) / 2
    rest = {o: o.matrix_world.copy() for o in hive}
    aim(scene, pivot, HIVE_VIEW, math.radians(16), (high - low).length * 0.92)
    upper = [o for o in hive if (o.matrix_world @ Vector(o.bound_box[0])).y > pivot.y]
    cell_low, cell_high = bounds(upper)
    mouth = Vector((pivot.x, cell_high.y - 0.1, cell_high.z - 0.16))
    hives, mouths = [], []
    for i in range(HIVE_TILTS):
        tilt = -math.radians(HIVE_TIP_DEGREES) * i / (HIVE_TILTS - 1)
        turn = Matrix.Translation(pivot) @ Matrix.Rotation(tilt, 4, 'X') @ Matrix.Translation(-pivot)
        for obj, matrix in rest.items():
            obj.matrix_world = turn @ matrix
        px = render(scene, HIVE_W, HIVE_H, 1)
        hives.append(np.concatenate([hive_tone(px), px[..., 3:]], -1))
        at = world_to_camera_view(scene, scene.camera, turn @ mouth)
        mouths.append([round(at.x - 0.5, 4), round(0.5 - at.y, 4)])

    for obj in hive:
        obj.hide_render = True
    ball.hide_render = False
    aim(scene, Vector((0, 0, 0)), math.radians(250), math.radians(20), POLLEN['radius'] * 2.06)
    balls = []
    for i in range(POLLEN_TURNS):
        ball.matrix_world = Matrix.Rotation(2 * math.pi * i / POLLEN_TURNS, 4, 'X') @ pollen_rest
        px = render(scene, POLLEN_SIZE, POLLEN_SIZE, 1)
        balls.append(np.concatenate([neutral(px), px[..., 3:]], -1))

    hive_sheet, ball_sheet = tile(hives, 3), tile(balls, POLLEN_TURNS)
    ball_row = np.zeros((POLLEN_SIZE, hive_sheet.shape[1], 4), dtype=np.float32)
    ball_row[:, :ball_sheet.shape[1]] = ball_sheet
    save_webp(np.concatenate([ball_row, hive_sheet]), PROPS_OUT, 86)
    return {'hive': {'width': HIVE_W, 'height': HIVE_H, 'cols': 3, 'mouths': mouths},
            'pollen': {'size': POLLEN_SIZE, 'turns': POLLEN_TURNS, 'top': hive_sheet.shape[0]}}


def main():
    robot_file, field_file = sys.argv[-2:]
    parts, points = load_robot(robot_file)
    hive, ball = import_props(field_file)
    pollen, pollen_rest = make_pollen(ball, len(POLLEN['intakes']))
    centre = Vector((points.min(0) + points.max(0)) / 2)
    scene, rig = setup_scene(points, centre)
    gradient = logo_gradient()
    if os.environ.get('BAKE_ONLY') == 'parked':
        pose(parts, pollen, pollen_rest, SHOW['end'], centre)
        bake_parked(scene, gradient)
        return
    index = bake_show(scene, parts, pollen, pollen_rest, centre, gradient)
    bake_parked(scene, gradient)
    baked = {'sheetCols': SHEET_COLS, 'index': index, 'rig': rig,
             **bake_props(scene, hive, ball, pollen_rest)}
    with open(os.path.join(BOOT, 'baked.json'), 'w') as f:
        json.dump(baked, f)
    print('BAKED', len(set(index)), 'distinct of', len(index), 'frames', rig)


main()
