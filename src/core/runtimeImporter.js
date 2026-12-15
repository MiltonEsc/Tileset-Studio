export const GODOT_ANIMATION = `extends TileMapLayer
@export var stride: int
@export var frames: int
@export var duration: int
var elapsed := 0.0
var previous := 0

func _process(delta: float) -> void:
	elapsed += delta * 1000.0
	var slot := int(elapsed / duration) % frames
	if slot == previous:
		return
	previous = slot
	for pos in get_used_cells():
		var cell := get_cell_atlas_coords(pos)
		var idx := (cell.y * 8 + cell.x) % stride
		if idx == 0:
			continue
		var target := idx + slot * stride
		set_cell(pos, get_cell_source_id(pos), Vector2i(target % 8, target / 8))
`
