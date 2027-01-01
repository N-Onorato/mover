import { Fragment } from 'react'
import { Layer, Shape, Text } from 'react-konva'
import type { Context } from 'konva/lib/Context'
import { furnitureRadii } from '../../entities/geometry'
import { useProjectStore } from '../../store/projectStore'
import { useUIStore } from '../../store/uiStore'
import { withFurnitureDragPreview } from './dragPreview'
import { activeFurnitureLayout, activeFurnitureInstances, layoutFurniture } from '../../project/layouts'

interface Props {
  pixelsPerUnit: number
  /** Which furniture layout to draw. Defaults to the active one - the main
   * canvas. A comparison pane passes its own id (L1, #28) and, since only the
   * active layout is editable, gets no drag preview: `dragState` describes a
   * gesture on the active layout's instances, whose ids don't exist here. */
  layoutId?: string
}

export function FurnitureLayer({ pixelsPerUnit: ppu, layoutId }: Props) {
  const instances = useProjectStore((s) =>
    layoutId === undefined ? activeFurnitureInstances(s.project) : layoutFurniture(s.project, layoutId),
  )
  // Resolved through activeFurnitureLayout (not the raw id) so a pane for the
  // layout a dangling active id falls back to still previews its own drags.
  const isActiveLayout = useProjectStore(
    (s) => layoutId === undefined || layoutId === activeFurnitureLayout(s.project)?.id,
  )
  const dragStateRaw = useUIStore((s) => s.dragState)
  const showLayer = useUIStore((s) => s.showLayers.furniture)
  const dragState = isActiveLayout ? dragStateRaw : null

  if (!showLayer) return <Layer />

  return (
    <Layer>
      {instances.filter((f) => f.visible).map((f) => {
        const live = withFurnitureDragPreview(f, dragState)
        const { x, y, width, depth, rotation } = live
        const { rx, ry } = furnitureRadii(live)

        const cx = (x + width / 2) * ppu
        const cy = (y + depth / 2) * ppu
        const w = width * ppu
        const h = depth * ppu

        return (
          <Fragment key={f.id}>
            <Shape
              x={cx}
              y={cy}
              rotation={rotation}
              sceneFunc={(ctx, shape) => {
                traceRoundedRect(ctx, w, h, rx * ppu, ry * ppu)
                ctx.fillStrokeShape(shape)
              }}
              fill={f.fillColor}
              stroke="#00000055"
              strokeWidth={1}
            />
            {f.label && (
              <Text
                x={cx}
                y={cy}
                text={f.label}
                align="center"
                verticalAlign="middle"
                offsetX={w / 2}
                offsetY={h / 2}
                width={w}
                height={h}
                fill="#1a1a1a"
                fontSize={12}
                rotation={rotation}
                listening={false}
              />
            )}
          </Fragment>
        )
      })}
    </Layer>
  )
}


/** A w x h box centred on the origin with elliptical rx x ry corners. */
function traceRoundedRect(ctx: Context, w: number, h: number, rx: number, ry: number) {
  const x0 = -w / 2
  const y0 = -h / 2
  const c = ctx._context
  c.beginPath()
  c.moveTo(x0 + rx, y0)
  c.lineTo(-x0 - rx, y0)
  c.ellipse(-x0 - rx, y0 + ry, rx, ry, 0, -Math.PI / 2, 0)
  c.lineTo(-x0, -y0 - ry)
  c.ellipse(-x0 - rx, -y0 - ry, rx, ry, 0, 0, Math.PI / 2)
  c.lineTo(x0 + rx, -y0)
  c.ellipse(x0 + rx, -y0 - ry, rx, ry, 0, Math.PI / 2, Math.PI)
  c.lineTo(x0, y0 + ry)
  c.ellipse(x0 + rx, y0 + ry, rx, ry, 0, Math.PI, Math.PI * 1.5)
  c.closePath()
}
