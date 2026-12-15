extends SceneTree

func _initialize():
	call_deferred("capture")

func capture():
	var level = load("res://level_importer.gd").build("res://level.json")
	root.add_child(level)
	level.process_mode = Node.PROCESS_MODE_DISABLED
	await RenderingServer.frame_post_draw
	var screenshot = root.get_texture().get_image()
	print("capture ", screenshot.get_size())
	quit(screenshot.save_png("res://capture.png"))
