import { useLayoutEffect, useRef } from 'react'
import { type InstancedMesh, Object3D } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { buildPark } from './parkModel'

/** One scene unit is a hundred metres of park, so the model on the table is about 21 units long. */
export const PARK_SCALE = 0.01

let built: ReturnType<typeof buildPark> | null = null

export function ParkMiniature({ onTap }: { onTap: (event: ThreeEvent<MouseEvent>) => void }) {
  const park = (built ??= buildPark())
  const trees = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const mesh = trees.current
    if (!mesh) return
    const dummy = new Object3D()
    park.trees.forEach(({ at, height, turn, color }, index) => {
      dummy.position.set(at[0], 0, -at[1])
      dummy.rotation.y = turn
      dummy.scale.setScalar(height)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      mesh.setColorAt(index, color)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [park])

  return (
    <group scale={PARK_SCALE} onClick={onTap}>
      <mesh geometry={park.land} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.86} metalness={0.02} />
      </mesh>
      <mesh geometry={park.water} receiveShadow>
        <meshStandardMaterial color="#3d6f78" roughness={0.12} metalness={0.2} />
      </mesh>
      <instancedMesh ref={trees} args={[park.tree, undefined, park.trees.length]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </instancedMesh>
    </group>
  )
}
