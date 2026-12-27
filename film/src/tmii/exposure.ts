/** How the camera is set: everything a photographer would choose. */
export interface Exposure {
  /** stops brighter or darker */
  stops: number
  /** white balance as gains for red and blue */
  warm: number
  cool: number
  contrast: number
  saturation: number
  /** light that strays inside the lens */
  flare: number
  vignette: number
  grain: number
}

export const DAYLIGHT: Exposure = { stops: 1.38, warm: 0.76, cool: 1.62, contrast: 1.35, saturation: 1, flare: 0.05, vignette: 0.12, grain: 0.02 }
