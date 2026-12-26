import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { blankCanvas, INKS, stampSheet } from './artwork'
import { areaAround, AREA, siteOf, type Progress } from './game'
import type { Point } from './kit'
import { MUSEUM_IDS, MUSEUMS, type MuseumId } from './museums'
import { toScene } from './views'

const GOLD = '#f0c169'

function pinTexture(id: MuseumId) {
  const canvas = blankCanvas(224)
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#f4f1e6'
  pen.strokeStyle = INKS[MUSEUMS[id].ink]
  pen.lineWidth = 9
  pen.beginPath()
  pen.arc(112, 112, 105, 0, Math.PI * 2)
  pen.fill()
  pen.stroke()
  pen.drawImage(stampSheet(id), 34, 34, 156, 156)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function Pin({ id }: { id: MuseumId }) {
  const map = useMemo(() => pinTexture(id), [id])
  const { at: [east, north] } = siteOf(id)
  const [x, y, z] = toScene(east, north)
  const get = useThree((state) => state.get)
  useEffect(() => {
    const { gl, invalidate } = get()
    gl.shadowMap.needsUpdate = true
    invalidate()
    return () => { gl.shadowMap.needsUpdate = true }
  }, [get])
  return (
    <group position={[x, y, z]}>
      <mesh position-y={0.42} castShadow>
        <cylinderGeometry args={[0.018, 0.018, 0.84, 8]} />
        <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.35} />
      </mesh>
      <sprite position-y={1.02} scale={0.72}>
        <spriteMaterial map={map} toneMapped={false} />
      </sprite>
    </group>
  )
}

export function MapMarks({ progress, area, tapped }: { progress: Progress; area: MuseumId | null; tapped: Point | null }) {
  return (
    <>
      {MUSEUM_IDS.filter((id) => progress.stamps[id]).map((id) => <Pin key={id} id={id} />)}
      {area && (
        <group position={toScene(...areaAround(area), 3) as [number, number, number]} rotation-x={-Math.PI / 2}>
          <mesh>
            <circleGeometry args={[AREA / 100, 72]} />
            <meshBasicMaterial color={GOLD} transparent opacity={0.2} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh position-z={0.004}>
            <ringGeometry args={[AREA / 100 - 0.05, AREA / 100, 72]} />
            <meshBasicMaterial color={GOLD} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      )}
      {tapped && (
        <mesh position={toScene(...tapped, 4) as [number, number, number]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.15, 0.2, 40]} />
          <meshBasicMaterial color="#fff4d8" transparent opacity={0.9} depthTest={false} toneMapped={false} />
        </mesh>
      )}
    </>
  )
}
