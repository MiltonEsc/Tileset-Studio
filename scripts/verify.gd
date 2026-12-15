extends SceneTree

func _initialize():
	var data = JSON.parse_string(FileAccess.get_file_as_string("res://level.json"))
	var level = load("res://level_importer.gd").build("res://level.json")
	var terrain = level.get_child(0)
	for i in data.layers[0].data.size():
		var coord = terrain.get_cell_atlas_coords(Vector2i(i % int(data.width),i / int(data.width)))
		assert(coord.y*8 + coord.x == data.layers[0].data[i])
	var first = terrain.get_cell_atlas_coords(Vector2i.ZERO)
	terrain._process(terrain.duration * 0.0011)
	assert(terrain.get_cell_atlas_coords(Vector2i.ZERO) != first)
	for i in data.props.size():
		var obj = level.get_child(data.layers.size()+i)
		var prop = data.props[i]
		var crop = data.objectAtlas.crops[int(prop.crop)]
		assert(obj.texture != null and obj.flip_h == prop.flipX)
		assert(obj.region_rect == Rect2(crop.left,crop.top,crop.width,crop.height))
	assert(level.get_child(-1).get_child_count() == data.colliders.size())
	print("PASS cells=",terrain.get_used_cells().size()," props=",data.props.size()," collisions=",data.colliders.size())
	level.free()
	quit()
