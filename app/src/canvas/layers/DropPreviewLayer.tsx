import { Layer, Rect } from 'react-konva'
import { useUIStore } from '../../store/uiStore'

/** Dashed outline of where a catalog piece being dragged will land. */
export function DropPreviewLayer({ pixelsPerUnit: ppu }: { pixelsPerUnit: number }) {
  const landing = useUIStore((s) => s.furnitureDrag?.landing)
  if (!landing) return null
  return (
    <Layer listening={false}>
      <Rect
        x={landing.x * ppu}
        y={landing.y * ppu}
        width={landing.width * ppu}
        height={landing.depth * ppu}
        stroke="#4a9eff"
        strokeWidth={2}
        dash={[6, 4]}
      />
    </Layer>
  )
}
