import numpy as np

from splat_pipeline.align import estimate_down, rotation_onto


def random_rotation(seed=3):
    q, _ = np.linalg.qr(np.random.default_rng(seed).normal(size=(3, 3)))
    return q if np.linalg.det(q) > 0 else -q


def camera_axes(yaws, pitch_deg, roll_noise_deg=0.0, seed=0):
    """Right and image-down axes of phone cameras in a world with gravity along +Y (COLMAP's convention).

    `pitch_deg` > 0 tilts every camera down, like holding a phone to film the floor and furniture.
    """
    rng = np.random.default_rng(seed)
    pitch = np.radians(pitch_deg)
    rights, downs = [], []
    for yaw in yaws:
        forward = np.array([np.sin(yaw) * np.cos(pitch), np.sin(pitch), np.cos(yaw) * np.cos(pitch)])
        right = np.array([np.cos(yaw), 0.0, -np.sin(yaw)])
        down = np.cross(forward, right)
        roll = np.radians(rng.normal(0.0, roll_noise_deg)) if roll_noise_deg else 0.0
        rights.append(np.cos(roll) * right + np.sin(roll) * down)
        downs.append(np.cos(roll) * down - np.sin(roll) * right)
    return np.array(rights), np.array(downs)


def angle_deg(a, b):
    return float(np.degrees(np.arccos(np.clip(a @ b / np.linalg.norm(a) / np.linalg.norm(b), -1.0, 1.0))))


def test_finds_gravity_through_a_consistent_downward_pitch():
    # Walking a room, phone tipped 20 degrees down the whole time, a little hand roll, model frame arbitrary.
    rights, downs = camera_axes(np.linspace(0, 2 * np.pi, 120), pitch_deg=20, roll_noise_deg=3, seed=1)
    model_from_world = random_rotation()
    down, method = estimate_down(rights @ model_from_world.T, downs @ model_from_world.T)
    assert method == "camera-right-axes"
    assert angle_deg(down, model_from_world @ np.array([0.0, 1.0, 0.0])) < 2.0


def test_mean_of_image_down_would_have_been_off_by_the_pitch_on_a_half_turn():
    # Facing only half the room, averaging image-down leaves much of the pitch in; the right axes do not.
    rights, downs = camera_axes(np.linspace(0, np.pi / 2, 60), pitch_deg=20, seed=2)
    assert angle_deg(downs.mean(axis=0), np.array([0.0, 1.0, 0.0])) > 10.0
    down, method = estimate_down(rights, downs)
    assert method == "camera-right-axes"
    assert angle_deg(down, np.array([0.0, 1.0, 0.0])) < 1.0


def test_falls_back_to_mean_down_when_every_camera_faces_one_way():
    rights, downs = camera_axes(np.zeros(30), pitch_deg=0, seed=3)
    down, method = estimate_down(rights, downs)
    assert method == "camera-down-mean"
    assert angle_deg(down, np.array([0.0, 1.0, 0.0])) < 1.0


def test_refuses_when_cameras_disagree_about_down():
    rights, downs = camera_axes(np.linspace(0, 2 * np.pi, 40), pitch_deg=0)
    downs[::2] *= -1  # half the frames upside down
    assert estimate_down(rights, downs) is None
    assert estimate_down(rights[:2], downs[:2]) is None


def test_rotation_onto_is_a_proper_rotation_including_opposite_vectors():
    target = np.array([0.0, 1.0, 0.0])
    for source in (np.array([0.3, -0.2, 0.93]), np.array([0.0, 1.0, 0.0]), np.array([0.0, -1.0, 0.0])):
        source = source / np.linalg.norm(source)
        rotation = rotation_onto(source, target)
        assert np.allclose(rotation @ source, target, atol=1e-9)
        assert np.allclose(rotation @ rotation.T, np.eye(3), atol=1e-9)
        assert abs(np.linalg.det(rotation) - 1.0) < 1e-9


def _axis_rotation(axis: str, degrees: float) -> np.ndarray:
    c, s = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    if axis == "x":
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def test_level_reconstruction_stands_a_tilted_model_upright():
    import pycolmap

    from splat_pipeline.align import level_reconstruction

    # Cameras walk a loop, pitched 20 degrees down, in a world whose up is -Y (gravity +Y); then the whole model is tilted
    # 21 degrees about X, as COLMAP's arbitrary frame was for room-test-1.
    tilt = _axis_rotation("x", 21.0)
    model = pycolmap.Reconstruction()
    model.add_camera_with_trivial_rig(pycolmap.Camera.create_from_model_id(1, pycolmap.CameraModelId.PINHOLE, 500.0, 640, 480))
    for index in range(12):
        cam_from_world = _axis_rotation("x", -20.0) @ _axis_rotation("y", index * 30.0) @ tilt.T
        center = tilt @ np.array([np.cos(index), 0.0, np.sin(index)])
        image = pycolmap.Image(name=f"{index}.jpg", camera_id=1, image_id=index + 1)
        model.add_image_with_trivial_frame(image, pycolmap.Rigid3d(pycolmap.Rotation3d(cam_from_world), -cam_from_world @ center))
    point = model.add_point3D(tilt @ np.array([0.0, 2.0, 0.0]), pycolmap.Track(), np.zeros(3, dtype=np.uint8))

    level = level_reconstruction(model)

    assert level is not None
    assert abs(level.tilt_deg - 21.0) < 0.5
    for image in model.images.values():
        rotation = image.cam_from_world().rotation.matrix()
        assert abs(rotation[0][1]) < 1e-6  # image right is level
        assert rotation[1][1] > 0  # image down points along +Y
    np.testing.assert_allclose(model.points3D[point].xyz, [0.0, 2.0, 0.0], atol=1e-6)  # points turn with the cameras


def test_level_reconstruction_leaves_a_model_with_no_posed_images_alone():
    import pycolmap

    from splat_pipeline.align import level_reconstruction

    assert level_reconstruction(pycolmap.Reconstruction()) is None
