/** Files written by tools/pack.py. Positions are quarter-metres from the stadium: x east, z south. */
type Numbers = Int16Array<ArrayBuffer> | Int32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>
export interface Pack { info: { unit: number; tile: number; bounds: [number, number, number, number]; count: number; modelled: Record<string, [number, number][]> }; shorts(name: string): Int16Array<ArrayBuffer>; ints(name: string): Int32Array<ArrayBuffer>; bytes(name: string): Uint8Array<ArrayBuffer> }

export async function loadPack(url: string): Promise<Pack> {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`)
  const raw = await answer.arrayBuffer(), size = new DataView(raw).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as { info: Pack['info'] } & Record<string, [string, number, number]>
  const read = <T extends Numbers>(name: string, kind: string, Kind: new (b: ArrayBuffer, at: number, n: number) => T) => {
    const [stored, at, n] = head[name]
    if (stored !== kind) throw new Error(`${name} is ${stored}, not ${kind}`)
    return new Kind(raw, 4 + size + at, n)
  }
  return {
    info: head.info,
    shorts: (name) => read(name, 'int16', Int16Array<ArrayBuffer>), ints: (name) => read(name, 'int32', Int32Array<ArrayBuffer>), bytes: (name) => read(name, 'uint8', Uint8Array<ArrayBuffer>),
  }
}

/** x, z, height above ground, repeated. */
export type Flat = number[]
export interface Plan {
  /** labels: street name, x, z */
  routes: Record<string, { km: number; line: Flat; labels: [string, number, number][] }>
  shuttle: { km: number; line: Flat }
  segments: Record<string, { w: number; line: Flat }[]>
  /** on foot from a GBK gate to a plaza: "barat-1" is Plaza Barat from Gate 1 */
  walks: Record<string, Flat>
  /** x, z, latitude, longitude */
  places: Record<string, [number, number, number, number]>
}
export const loadPlan = async (url: string): Promise<Plan> => {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`)
  return answer.json() as Promise<Plan>
}
