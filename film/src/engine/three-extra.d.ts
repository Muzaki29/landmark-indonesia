// SunLight ships with three r186, but @types/three in this project does not describe it yet.
declare module 'three/examples/jsm/lights/SunLight.js' {
  import { DirectionalLightShadow, Light } from 'three'

  export class SunLight extends Light<DirectionalLightShadow> {
    constructor(color?: number | string, intensity?: number)
  }
}
