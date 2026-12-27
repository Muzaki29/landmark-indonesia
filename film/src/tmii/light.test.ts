import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { real, shadowTwin, type Patch } from './light'

type Hook = Parameters<THREE.Material['onBeforeCompile']>[0]

describe('light added to the standard material', () => {
  it('finds every place in the shaders of this version of three', () => {
    const slots = ['vertexHead', 'vertex', 'normal', 'head', 'color', 'rough', 'metal', 'bump', 'glow', 'final', 'through', 'canopy', 'shine'] as const
    const patch = Object.fromEntries(slots.map((s) => [s, `<${s}>`])) as Patch, shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
    real(new THREE.MeshStandardMaterial(), patch).onBeforeCompile(shader as Hook, undefined as never)
    const all = shader.vertexShader + shader.fragmentShader
    for (const s of slots) expect(all.split(`<${s}>`).length, s).toBe(2)
    for (const s of ['ambientFrom(inverseTransformDirection', 'throughAir(gl_FragColor.rgb', 'vWn = normalize', '#define RE_Direct RE_Direct_Thin']) expect(all.split(s).length, s).toBe(2)
    expect(shader.fragmentShader).not.toContain('iblIrradiance += getIBLIrradiance( geometryNormal );')
  })

  it('moves the shadow with its object', () => {
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: '' }
    shadowTwin({ vertexHead: 'mark_head', vertex: 'mark_move' }).onBeforeCompile(shader as unknown as Hook, undefined as never)
    expect(shader.vertexShader).toContain('mark_head')
    expect(shader.vertexShader).toContain('mark_move')
  })
})
