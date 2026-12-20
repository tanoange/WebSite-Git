import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type ProceduralModelOptions = {
  wireframe?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  textureSize?: number;
  textureAnisotropy?: number;
  qualityPriority?: 'reference-fidelity' | 'balanced';
};

export type ProceduralModelRuntime = {
  nodes: Record<string, THREE.Object3D>;
  meshes: Record<string, THREE.Mesh>;
  sockets: Record<string, THREE.Object3D>;
  colliders: Record<string, unknown>;
  destructionGroups: Record<string, THREE.Object3D[]>;
};

type SculptMaterialSpec = Record<string, any>;

function buildTubeGeometry(
  path: { points: [number, number, number][]; radius?: number; radialSegments?: number; closed?: boolean },
): THREE.TubeGeometry {
  const vectors = path.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vectors, path.closed ?? false);
  const tubularSegments = Math.max(8, path.points.length * 6);
  return new THREE.TubeGeometry(curve, tubularSegments, path.radius ?? 0.05, path.radialSegments ?? 8, path.closed ?? false);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function readLayerNumber(value: unknown, keys: string[], fallback: number): number {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of keys) {
      if (typeof record[key] === 'number') return record[key] as number;
    }
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = /^#[0-9a-f]{3}$/i.test(hex)
    ? '#' + hex.slice(1).split('').map((part) => part + part).join('')
    : hex;
  const value = /^#[0-9a-f]{6}$/i.test(normalized) ? Number.parseInt(normalized.slice(1), 16) : 0x8a7a5f;
  return [clampAlbedoChannel((value >> 16) & 255), clampAlbedoChannel((value >> 8) & 255), clampAlbedoChannel(value & 255)];
}

function materialPalette(spec: SculptMaterialSpec): string[] {
  const palette = spec.colorVariation?.palette;
  if (Array.isArray(palette) && palette.length > 0) return palette.filter((value) => typeof value === 'string');
  const secondary = spec.albedo?.secondary;
  const colors = [spec.baseColor ?? spec.color ?? spec.albedo?.dominant, ...(Array.isArray(secondary) ? secondary : [])];
  return colors.filter((value): value is string => typeof value === 'string' && value.startsWith('#'));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function clampAlbedoChannel(value: number): number {
  return Math.max(30, Math.min(240, Math.round(value)));
}

function clampPbrF0(value: number): number {
  return Math.max(0.02, Math.min(1, value));
}

function clampPbrIor(value: number): number {
  return Math.max(1, Math.min(2.5, value));
}

function clampPbrMetalness(value: number): number {
  return value >= 0.5 ? 1 : 0;
}

function clampedAlbedoColor(spec: SculptMaterialSpec): THREE.Color {
  const source = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  // setStyle with an explicit SRGBColorSpace, NOT the numeric constructor.
  //
  // `new THREE.Color(r, g, b)` treats its arguments as LINEAR working-space components,
  // while an authored `baseColor` hex is sRGB. Feeding one to the other skipped the
  // transfer function and lifted every dark albedo: #2e2a28, authored as a near-black
  // vinyl, rendered at roughly sRGB 0.46 — a mid grey. The error is largest exactly where
  // it matters most, because the transfer curve is steepest near black.
  return new THREE.Color().setStyle(source, THREE.SRGBColorSpace);
}

function smoothCurve(value: number): number {
  return value * value * (3 - 2 * value);
}

function periodicHash(x: number, y: number, seed: number, periodX: number, periodY: number): number {
  const wrappedX = ((x % periodX) + periodX) % periodX;
  const wrappedY = ((y % periodY) + periodY) % periodY;
  let value = Math.imul(wrappedX + seed * 17, 374761393) ^ Math.imul(wrappedY + seed * 31, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function periodicValueNoise(u: number, v: number, seed: number, periodX: number, periodY: number): number {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothCurve(x - x0);
  const ty = smoothCurve(y - y0);
  const a = periodicHash(x0, y0, seed, periodX, periodY);
  const b = periodicHash(x0 + 1, y0, seed, periodX, periodY);
  const c = periodicHash(x0, y0 + 1, seed, periodX, periodY);
  const d = periodicHash(x0 + 1, y0 + 1, seed, periodX, periodY);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, tx), THREE.MathUtils.lerp(c, d, tx), ty);
}

type SurfaceBand = {
  frequency: number;
  amplitude: number;
  stretchX: number;
  stretchY: number;
  ridge: boolean;
};

function surfaceBands(spec: SculptMaterialSpec): SurfaceBand[] {
  const source = Array.isArray(spec.surfaceFrequencyBands) ? spec.surfaceFrequencyBands : [];
  const parsed = source.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const band = item as Record<string, unknown>;
    const frequency = typeof band.frequency === 'number' ? band.frequency : 0;
    const amplitude = typeof band.amplitude === 'number' ? band.amplitude : 0;
    if (frequency <= 0 || amplitude <= 0) return [];
    const stretch = Array.isArray(band.stretch) ? band.stretch : [1, 1];
    const description = `${String(band.pattern ?? '')} ${String(band.role ?? '')}`.toLowerCase();
    return [{
      frequency,
      amplitude,
      stretchX: typeof stretch[0] === 'number' ? Math.max(0.1, stretch[0]) : 1,
      stretchY: typeof stretch[1] === 'number' ? Math.max(0.1, stretch[1]) : 1,
      ridge: /(ridge|groove|grain|fiber|striated|crack)/.test(description),
    }];
  });
  return parsed.length > 0 ? parsed : [
    { frequency: 2, amplitude: 0.42, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 12, amplitude: 0.22, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 56, amplitude: 0.08, stretchX: 1, stretchY: 1, ridge: false },
  ];
}

function sampleSurface(u: number, v: number, bands: SurfaceBand[], seed: number): number {
  let value = 0;
  let weight = 0;
  for (let index = 0; index < bands.length; index += 1) {
    const band = bands[index];
    const periodX = Math.max(1, Math.round(band.frequency * band.stretchX));
    const periodY = Math.max(1, Math.round(band.frequency * band.stretchY));
    let sample = periodicValueNoise(u, v, seed + index * 1013, periodX, periodY);
    if (band.ridge) sample = 1 - Math.abs(sample * 2 - 1);
    value += sample * band.amplitude;
    weight += band.amplitude;
  }
  return weight > 0 ? clamp01(value / weight) : 0.5;
}

function mixPalette(colors: [number, number, number][], value: number): [number, number, number] {
  if (colors.length === 1) return colors[0];
  const scaled = clamp01(value) * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(scaled));
  const mix = scaled - index;
  const a = colors[index];
  const b = colors[index + 1];
  return [
    Math.round(THREE.MathUtils.lerp(a[0], b[0], mix)),
    Math.round(THREE.MathUtils.lerp(a[1], b[1], mix)),
    Math.round(THREE.MathUtils.lerp(a[2], b[2], mix)),
  ];
}

type ColorGradientStop = { offset: number; color: string };
type ColorGradientSpec = {
  type: 'linear' | 'radial';
  axis: [number, number];
  stops: ColorGradientStop[];
};

function parseRgba(value: string): [number, number, number] {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value);
  if (!match) return [138, 122, 95];
  return [clampAlbedoChannel(Number(match[1])), clampAlbedoChannel(Number(match[2])), clampAlbedoChannel(Number(match[3]))];
}

// Analytical per-pixel gradient sample. The extraction schema's colorGradient carries
// exact rgba(...) stop colors (see extract_part_color_recipe.py), so this samples the
// same trend directly in JS math rather than round-tripping through a Canvas 2D
// createLinearGradient/createRadialGradient object — same visual result, and it composes
// directly with the existing noise/height-correlated colorVariation blend below.
function sampleColorGradient(gradient: ColorGradientSpec, u: number, v: number): [number, number, number] {
  const stops = gradient.stops.length >= 2 ? gradient.stops : [{ offset: 0, color: 'rgba(138,122,95,1)' }, { offset: 1, color: 'rgba(138,122,95,1)' }];
  let t: number;
  if (gradient.type === 'radial') {
    const [cx, cy] = gradient.axis;
    const dx = u - cx;
    const dy = v - cy;
    const maxRadius = Math.max(0.001, Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy)));
    t = clamp01(Math.hypot(dx, dy) / maxRadius);
  } else {
    const [ax, ay] = gradient.axis;
    const projection = (u - 0.5) * ax + (v - 0.5) * ay;
    const maxProjection = 0.5 * (Math.abs(ax) + Math.abs(ay)) || 0.5;
    t = clamp01(projection / maxProjection + 0.5);
  }
  const scaled = t * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.max(0, Math.floor(scaled)));
  const mix = scaled - index;
  const a = parseRgba(stops[index].color);
  const b = parseRgba(stops[index + 1].color);
  return [
    THREE.MathUtils.lerp(a[0], b[0], mix),
    THREE.MathUtils.lerp(a[1], b[1], mix),
    THREE.MathUtils.lerp(a[2], b[2], mix),
  ];
}

function writePixel(data: Uint8ClampedArray, offset: number, red: number, green: number, blue: number): void {
  data[offset] = Math.max(0, Math.min(255, Math.round(red)));
  data[offset + 1] = Math.max(0, Math.min(255, Math.round(green)));
  data[offset + 2] = Math.max(0, Math.min(255, Math.round(blue)));
  data[offset + 3] = 255;
}

function makeCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function createMapTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [2, 2];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 2,
    typeof repeat[1] === 'number' ? repeat[1] : 2,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

type ProceduralTextureSet = {
  albedo: THREE.Texture;
  roughness: THREE.Texture;
  height: THREE.Texture;
  normal: THREE.Texture;
  ao: THREE.Texture;
  source: 'reference-pixel-extraction' | 'procedural';
};

function referenceMapUrl(spec: SculptMaterialSpec, channel: string): string | null {
  const reference = spec.referencePbr;
  if (!reference || typeof reference !== 'object') return null;
  if (reference.usable === false) return null;
  const confidence = typeof reference.confidence === 'number'
    ? reference.confidence
    : (typeof reference.estimatedFidelity === 'number' ? reference.estimatedFidelity : 0);
  const threshold = typeof reference.targetThreshold === 'number' ? reference.targetThreshold : 0.7;
  if (confidence < threshold) return null;
  const maps = reference.maps;
  if (!maps || typeof maps !== 'object') return null;
  const map = (maps as Record<string, unknown>)[channel];
  if (!map || typeof map !== 'object') return null;
  const record = map as Record<string, unknown>;
  const url = typeof record.url === 'string' && record.url.trim() ? record.url : record.path;
  return typeof url === 'string' && url.trim() ? url : null;
}

function createLoadedMapTexture(
  url: string,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.Texture {
  const texture = new THREE.TextureLoader().load(url);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [1, 1];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 1,
    typeof repeat[1] === 'number' ? repeat[1] : 1,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

function makeReferenceTextureSet(spec: SculptMaterialSpec, options: ProceduralModelOptions): ProceduralTextureSet | null {
  const albedo = referenceMapUrl(spec, 'albedo');
  const roughness = referenceMapUrl(spec, 'roughness');
  const height = referenceMapUrl(spec, 'height');
  const normal = referenceMapUrl(spec, 'normal');
  const ao = referenceMapUrl(spec, 'ao');
  if (!albedo || !roughness || !height || !normal || !ao) return null;
  return {
    albedo: createLoadedMapTexture(albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createLoadedMapTexture(roughness, THREE.NoColorSpace, spec, options),
    height: createLoadedMapTexture(height, THREE.NoColorSpace, spec, options),
    normal: createLoadedMapTexture(normal, THREE.NoColorSpace, spec, options),
    ao: createLoadedMapTexture(ao, THREE.NoColorSpace, spec, options),
    source: 'reference-pixel-extraction',
  };
}

function makeProceduralTextureSet(
  id: string,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): ProceduralTextureSet | null {
  if (typeof document === 'undefined') return null;
  const qualityFirst = (options.qualityPriority ?? 'reference-fidelity') === 'reference-fidelity';
  const requested = options.textureSize ?? spec.textureResolution;
  const requestedSize = typeof requested === 'number' && Number.isFinite(requested)
    ? requested
    : (qualityFirst ? 1024 : 512);
  const size = Math.max(256, Math.min(2048, 2 ** Math.round(Math.log2(requestedSize))));
  const canvases = {
    albedo: makeCanvas(size),
    roughness: makeCanvas(size),
    height: makeCanvas(size),
    normal: makeCanvas(size),
    ao: makeCanvas(size),
  };
  const contexts = {
    albedo: canvases.albedo.getContext('2d'),
    roughness: canvases.roughness.getContext('2d'),
    height: canvases.height.getContext('2d'),
    normal: canvases.normal.getContext('2d'),
    ao: canvases.ao.getContext('2d'),
  };
  if (!contexts.albedo || !contexts.roughness || !contexts.height || !contexts.normal || !contexts.ao) return null;
  const images = {
    albedo: contexts.albedo.createImageData(size, size),
    roughness: contexts.roughness.createImageData(size, size),
    height: contexts.height.createImageData(size, size),
    normal: contexts.normal.createImageData(size, size),
    ao: contexts.ao.createImageData(size, size),
  };
  const seed = hashString(id);
  const bands = surfaceBands(spec);
  const heightField = new Float32Array(size * size);
  const roughnessField = new Float32Array(size * size);
  const palette = materialPalette(spec);
  const fallback = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  const colors = (palette.length >= 2 ? palette : [fallback, '#6E614B', '#A08F70']).map(hexToRgb);
  const baseRoughness = clamp01(readLayerNumber(spec.roughness, ['base'], 0.76));
  const roughnessVariation = clamp01(readLayerNumber(spec.roughness, ['variation'], 0.18));
  const colorAmplitude = clamp01(readLayerNumber(spec.colorVariation, ['amplitude', 'variation'], 0.18));
  const heightCorrelation = clamp01(readLayerNumber(spec.colorVariation, ['heightCorrelation'], 0.3));
  const colorGradient: ColorGradientSpec | undefined = spec.colorGradient;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const index = y * size + x;
      const height = sampleSurface(u, v, bands, seed + 101);
      const roughNoise = sampleSurface(u, v, bands, seed + 7001);
      const colorNoise = sampleSurface(u, v, bands, seed + 15013);
      heightField[index] = height;
      roughnessField[index] = clamp01(baseRoughness + (roughNoise - 0.5) * roughnessVariation * 2);
      let color: [number, number, number];
      if (colorGradient) {
        // Evidence-derived spatial gradient (Plan 1.3 Workstream C) takes priority
        // over the noise-based palette blend below — it is a measured trend, not a guess.
        color = sampleColorGradient(colorGradient, u, v);
      } else {
        const paletteValue = clamp01(
          0.5 + (colorNoise - 0.5) * colorAmplitude * 2 + (height - 0.5) * heightCorrelation
        );
        color = mixPalette(colors, paletteValue);
      }
      writePixel(images.albedo.data, index * 4, color[0], color[1], color[2]);
    }
  }
  const normalStrength = Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35));
  const aoStrength = clamp01(readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35));
  for (let y = 0; y < size; y += 1) {
    const up = ((y - 1 + size) % size) * size;
    const down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x += 1) {
      const left = (x - 1 + size) % size;
      const right = (x + 1) % size;
      const index = y * size + x;
      const center = heightField[index];
      const dx = (heightField[y * size + right] - heightField[y * size + left]) * normalStrength * 6;
      const dy = (heightField[down + x] - heightField[up + x]) * normalStrength * 6;
      const inverseLength = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const normalX = -dx * inverseLength;
      const normalY = -dy * inverseLength;
      const normalZ = inverseLength;
      const neighborAverage = (
        heightField[y * size + left] + heightField[y * size + right]
        + heightField[up + x] + heightField[down + x]
      ) * 0.25;
      const cavity = Math.max(0, neighborAverage - center);
      const ao = clamp01(1 - aoStrength * (cavity * 12 + (1 - center) * 0.16));
      const offset = index * 4;
      const heightByte = center * 255;
      const roughnessByte = roughnessField[index] * 255;
      writePixel(images.height.data, offset, heightByte, heightByte, heightByte);
      writePixel(images.roughness.data, offset, roughnessByte, roughnessByte, roughnessByte);
      writePixel(
        images.normal.data, offset,
        (normalX * 0.5 + 0.5) * 255,
        (normalY * 0.5 + 0.5) * 255,
        (normalZ * 0.5 + 0.5) * 255,
      );
      writePixel(images.ao.data, offset, ao * 255, ao * 255, ao * 255);
    }
  }
  contexts.albedo.putImageData(images.albedo, 0, 0);
  contexts.roughness.putImageData(images.roughness, 0, 0);
  contexts.height.putImageData(images.height, 0, 0);
  contexts.normal.putImageData(images.normal, 0, 0);
  contexts.ao.putImageData(images.ao, 0, 0);
  return {
    albedo: createMapTexture(canvases.albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createMapTexture(canvases.roughness, THREE.NoColorSpace, spec, options),
    height: createMapTexture(canvases.height, THREE.NoColorSpace, spec, options),
    normal: createMapTexture(canvases.normal, THREE.NoColorSpace, spec, options),
    ao: createMapTexture(canvases.ao, THREE.NoColorSpace, spec, options),
    source: 'procedural',
  };
}

function createSculptMaterial(id: string, spec: SculptMaterialSpec, options: ProceduralModelOptions, denseComponent = false): THREE.MeshPhysicalMaterial {
  // A material that declares -- with evidence -- that its subject carries no texture
  // detail gets NO texture set. Synthesising one anyway is not a harmless default: the
  // branch below then forces color to white and roughness to 1 and reads both from the
  // generated maps, so the authored albedo and the reference-derived roughness are both
  // discarded, and the model gains mottling the reference does not have. Measured on the
  // tuxedo cat, whose black fur rendered as speckled grey-and-white from a palette that
  // only ever described two flat regions.
  const textureless = (spec.textureless as { declared?: boolean } | undefined)?.declared === true;
  const textures = textureless
    ? null
    : makeReferenceTextureSet(spec, options) ?? makeProceduralTextureSet(id, spec, options);
  const material = new THREE.MeshPhysicalMaterial({
    color: textures ? 0xffffff : clampedAlbedoColor(spec),
    roughness: textures ? 1 : clamp01(readLayerNumber(spec.roughness, ['base'], 0.76)),
    metalness: clampPbrMetalness(readLayerNumber(spec.metalness, ['base'], 0.0)),
    clearcoat: clamp01(readLayerNumber(spec.clearcoat, ['base', 'amount'], 0)),
    clearcoatRoughness: clamp01(readLayerNumber(spec.clearcoatRoughness, ['base'], 0.25)),
    transmission: clamp01(readLayerNumber(spec.transmission, ['base', 'amount'], 0)),
    ior: clampPbrIor(readLayerNumber(spec.ior, ['base', 'value'], 1.5)),
    thickness: Math.max(0, readLayerNumber(spec.thickness, ['base', 'amount'], 0)),
    attenuationDistance: Math.max(0.001, readLayerNumber(spec.attenuationDistance, ['base', 'value'], Infinity)),
    attenuationColor: new THREE.Color(typeof spec.attenuationColor === 'string' ? spec.attenuationColor : '#ffffff'),
    sheen: clamp01(readLayerNumber(spec.sheen, ['base', 'amount'], 0)),
    sheenColor: new THREE.Color(typeof spec.sheenColor === 'string' ? spec.sheenColor : '#ffffff'),
    sheenRoughness: clamp01(readLayerNumber(spec.sheenRoughness, ['base'], 1.0)),
    iridescence: clamp01(readLayerNumber(spec.iridescence, ['base', 'amount'], 0)),
    iridescenceIOR: clampPbrIor(readLayerNumber(spec.iridescenceIOR, ['base', 'value'], 1.3)),
    anisotropy: clamp01(readLayerNumber(spec.anisotropy, ['base', 'amount'], 0)),
    anisotropyRotation: readLayerNumber(spec.anisotropy, ['rotation'], 0),
    specularIntensity: clampPbrF0(readLayerNumber(spec.specularF0 ?? spec.f0 ?? spec.specularIntensity, ['base', 'value'], 1.0)),
    specularColor: new THREE.Color(typeof spec.specularColor === 'string' ? spec.specularColor : '#ffffff'),
    emissive: new THREE.Color(typeof spec.emissive === 'string' ? spec.emissive : '#000000'),
    emissiveIntensity: Math.max(0, readLayerNumber(spec.emissiveIntensity, ['base'], 1.0)),
    opacity: clamp01(readLayerNumber(spec.opacity, ['base'], 1)),
    transparent: readLayerNumber(spec.transmission, ['base', 'amount'], 0) > 0 || readLayerNumber(spec.opacity, ['base'], 1) < 1,
    alphaTest: Math.max(0, readLayerNumber(spec.alpha, ['cutoff', 'alphaTest'], 0)),
    wireframe: options.wireframe ?? false,
    side: spec.doubleSided === true ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: spec.flatShading === true,
  });
  if (textures) {
    material.map = textures.albedo;
    material.roughnessMap = textures.roughness;
    material.normalMap = textures.normal;
    material.normalScale.setScalar(Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35)));
    material.aoMap = textures.ao;
    material.aoMap.channel = 0;
    material.aoMapIntensity = readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35);
    const denseMesh = denseComponent || spec.denseMesh === true || spec.geometryDensity === 'dense' || spec.topologyClass === 'dense';
    const bumpScale = Math.max(0, readLayerNumber(spec.bump, ['amplitude', 'strength'], 0));
    const effectiveBumpScale = denseMesh ? Math.max(0.05, bumpScale) : bumpScale;
    if (effectiveBumpScale > 0) {
      material.bumpMap = textures.height;
      material.bumpScale = effectiveBumpScale;
    }
    const displacementScale = Math.max(0, readLayerNumber(spec.displacement, ['amplitude', 'strength'], 0));
    const effectiveDisplacementScale = denseMesh ? Math.max(0.005, displacementScale) : displacementScale;
    if (effectiveDisplacementScale > 0) {
      material.displacementMap = textures.height;
      material.displacementScale = effectiveDisplacementScale;
      material.displacementBias = -effectiveDisplacementScale * 0.5;
    }
  }
  material.envMapIntensity = readLayerNumber(spec, ['envMapIntensity'], 0.8);
  material.userData.sculptMaterial = spec;
  material.userData.proceduralMapsIndependent = true;
  material.userData.pbrConstraints = { albedoRange: [30, 240], binaryMetalness: true, f0Range: [0.02, 1], iorRange: [1, 2.5] };
  material.userData.pbrTextureSource = textures?.source ?? 'flat-fallback';
  material.userData.referencePbr = spec.referencePbr ?? null;
  material.userData.referenceMaterialId = spec.referenceMaterialId ?? spec.materialReference?.profileId ?? null;
  material.userData.materialEvidence = spec.materialEvidence ?? null;
  material.userData.validationViews = spec.materialReference?.validationViews ?? [];
  material.needsUpdate = true;
  return material;
}

type AttachmentEndpoint = {
  start: THREE.Vector3;
  midpoint: THREE.Vector3;
  quaternion: THREE.Quaternion;
  length: number;
  baseRadius: number;
  endRadius: number;
};

function readVector3(value: unknown, fallback: [number, number, number]): THREE.Vector3 {
  if (Array.isArray(value) && value.length === 3 && value.every((item) => typeof item === 'number')) {
    return new THREE.Vector3(value[0], value[1], value[2]);
  }
  return new THREE.Vector3(fallback[0], fallback[1], fallback[2]);
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function makeAttachmentEndpoint(attachment: unknown): AttachmentEndpoint | null {
  if (!attachment || typeof attachment !== 'object') return null;
  const record = attachment as Record<string, unknown>;
  const start = readVector3(record.localStart, [0, 0, 0]);
  const end = readVector3(record.localEnd, [0, 1, 0]);
  const delta = end.clone().sub(start);
  const length = delta.length();
  if (length <= 0.0001) return null;
  const direction = delta.clone().normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  const baseRadius = Math.max(0.005, readNumber(record.baseRadius, 0.06));
  const endRadius = Math.max(0.003, readNumber(record.endRadius, baseRadius * 0.55));
  return {
    start,
    midpoint: delta.multiplyScalar(0.5),
    quaternion,
    length,
    baseRadius,
    endRadius,
  };
}

// Generated from ObjectSculptSpec target: Stylized long wavy hairstyle
// Sculpt build pass: blockout
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createStylizedLongWavyHairstyleModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Stylized long wavy hairstyle";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 34, "aspect": 0.8, "orientation": {"yaw": 0, "pitch": 0, "roll": 0}, "positionHint": [0, 0, 4.2], "note": "Rear view selected because only the back of the hairstyle is visible."}, "approximationNotes": ["Stylized standalone hairstyle from one rear view; front and hidden volume inferred.", "No identity, scalp, skin, or salon background modeled.", "Color control changes RGB tint only; it does not predict dye or bleaching results."]};
  root.userData.materialPipeline = {};
  root.userData.materialReferenceRegistry = null;

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["base"] = createSculptMaterial(
    "base",
    {"id": "base", "name": "Warm blonde base", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#C99A58", "color": "#C99A58", "albedo": {"dominant": "#936F4A", "secondary": ["#B89369", "#6B4C2E", "#DBBA8F"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_albedo.png", "url": "base_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#936F4A", "#B89369", "#6B4C2E", "#DBBA8F", "#392412"], "pattern": "reference-derived pixel palette", "amplitude": 0.267, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.502, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.758, "variation": 0.142, "map": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_roughness.png", "url": "base_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.243, "map": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_normal.png", "url": "base_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_height.png", "url": "base_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.033, "map": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_height.png", "url": "base_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0, "scale": 1, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_ao.png", "url": "base_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "base-strand-variation", "description": "Starting blonde tint; runtime updates harmonize this group.", "evidenceRefs": ["full-object"], "colorMultiplier": "preserve-luminance"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Starting blonde tint; runtime updates harmonize this group.", "referencePbr": {"version": "1.0", "sourceImage": "/Users/tanoange/Desktop/WebSite/.img2threejs/detail-inventory/zone-r1c1.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_albedo.png", "url": "base_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_roughness.png", "url": "base_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_height.png", "url": "base_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_normal.png", "url": "base_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/Users/tanoange/Desktop/WebSite/.img2threejs/hair-pbr/base_ao.png", "url": "base_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 360, "sourceHeight": 450, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 360, "height": 450}, "mask": {"backgroundColor": "#BF9360", "backgroundNoise": 85.399, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.6354, "heightP90Gradient": 0.07429, "roughnessBase": 0.758, "roughnessVariation": 0.142, "normalStrength": 0.243, "blurRadius": 21}, "palette": ["#936F4A", "#B89369", "#6B4C2E", "#DBBA8F", "#392412"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}},
    options
  );
  materialMap["highlight"] = createSculptMaterial(
    "highlight",
    {"id": "highlight", "name": "Light-catching strands", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#E5C078", "color": "#E5C078", "albedo": {"dominant": "#E5C078", "secondary": ["#F3D89E", "#C58A42"], "samplingNotes": "Illustrative starting palette; user may choose any RGB hue at runtime."}, "colorVariation": {"palette": ["#E5C078", "#F3D89E", "#C58A42"], "pattern": "longitudinal-strands", "amplitude": 0.24, "heightCorrelation": 0.4}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.32, "variation": 0.14, "map": "procedural strand breakup", "localResponse": "lower on narrow highlights, higher within grooves"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "longitudinal strand ridges", "strength": 0.22, "scale": 28, "space": "tangent"}, "bump": {"pattern": "fine longitudinal fiber ridges", "amplitude": 0.018, "scale": 40}, "displacement": {"pattern": "none", "amplitude": 0, "scale": 1, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "highlight-strand-variation", "description": "Light strands retain their highlight role under hue changes.", "evidenceRefs": ["full-object"], "colorMultiplier": "preserve-luminance"}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Light strands retain their highlight role under hue changes."},
    options
  );
  materialMap["shadow"] = createSculptMaterial(
    "shadow",
    {"id": "shadow", "name": "Deep underlayer", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#76502F", "color": "#76502F", "albedo": {"dominant": "#76502F", "secondary": ["#593C29", "#9A6838"], "samplingNotes": "Illustrative starting palette; user may choose any RGB hue at runtime."}, "colorVariation": {"palette": ["#76502F", "#593C29", "#9A6838"], "pattern": "longitudinal-strands", "amplitude": 0.24, "heightCorrelation": 0.4}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.55, "variation": 0.14, "map": "procedural strand breakup", "localResponse": "lower on narrow highlights, higher within grooves"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "longitudinal strand ridges", "strength": 0.22, "scale": 28, "space": "tangent"}, "bump": {"pattern": "fine longitudinal fiber ridges", "amplitude": 0.018, "scale": 40}, "displacement": {"pattern": "none", "amplitude": 0, "scale": 1, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "shadow-strand-variation", "description": "Dark underlayers preserve depth under hue changes.", "evidenceRefs": ["full-object"], "colorMultiplier": "preserve-luminance"}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Dark underlayers preserve depth under hue changes."},
    options
  );

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};

  const endpoint_root_0 = makeAttachmentEndpoint(null);
  const node_root_0 = new THREE.Group();
  node_root_0.name = "Base hairstyle volume__pivot";
  node_root_0.scale.set(1, 1, 1);
  if (endpoint_root_0) {
    node_root_0.position.copy(endpoint_root_0.start);
    node_root_0.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_root_0.position.set(0.0, 0.25, 0.0);
    node_root_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_root_0.userData.sculptComponent = {"id": "root", "name": "Base hairstyle volume", "level": "macro", "role": "body", "importance": 0.95, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth oval back hair volume beneath locks", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals"}, "parent": null, "attachment": null, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.25, 0], "rotation": [0, 0, 0], "scale": [1.5, 2.1, 0.62]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "shadow", "materialLayers": ["shadow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(118,80,47,1.0)", "secondaryAlbedo": "rgba(89,60,41,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(89,60,41,1.0)"}, {"position": 1, "color": "rgba(118,80,47,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_root_0.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["root"] ?? root).add(node_root_0);
  nodes["root"] = node_root_0;
  const mesh_root_0Geometry = endpoint_root_0
    ? new THREE.CylinderGeometry(endpoint_root_0.endRadius, endpoint_root_0.baseRadius, endpoint_root_0.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_root_0) {
    mesh_root_0Geometry.scale(1.5, 2.1, 0.62);
  }
  const mesh_root_0 = new THREE.Mesh(
    mesh_root_0Geometry,
    materialMap["shadow"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_root_0.name = "Base hairstyle volume";
  if (endpoint_root_0) {
    mesh_root_0.position.copy(endpoint_root_0.midpoint);
    mesh_root_0.quaternion.copy(endpoint_root_0.quaternion);
  }
  mesh_root_0.castShadow = options.castShadow ?? true;
  mesh_root_0.receiveShadow = options.receiveShadow ?? true;
  mesh_root_0.userData.sculptComponent = {"id": "root", "name": "Base hairstyle volume", "level": "macro", "role": "body", "importance": 0.95, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth oval back hair volume beneath locks", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals"}, "parent": null, "attachment": null, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.25, 0], "rotation": [0, 0, 0], "scale": [1.5, 2.1, 0.62]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "shadow", "materialLayers": ["shadow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(118,80,47,1.0)", "secondaryAlbedo": "rgba(89,60,41,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(89,60,41,1.0)"}, {"position": 1, "color": "rgba(118,80,47,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_root_0.add(mesh_root_0);
  meshes["root"] = mesh_root_0;
  colliders["root"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_root_0);

  const endpoint_crown_1 = makeAttachmentEndpoint(null);
  const node_crown_1 = new THREE.Group();
  node_crown_1.name = "Rounded crown__pivot";
  node_crown_1.scale.set(1, 1, 1);
  if (endpoint_crown_1) {
    node_crown_1.position.copy(endpoint_crown_1.start);
    node_crown_1.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_crown_1.position.set(0.0, 0.85, 0.05);
    node_crown_1.rotation.set(0.0, 0.0, 0.0);
  }
  node_crown_1.userData.sculptComponent = {"id": "crown", "name": "Rounded crown", "level": "macro", "role": "appendage", "importance": 0.95, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "rounded crown cap with subtle parting flow", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.85, 0.05], "rotation": [0, 0, 0], "scale": [1.35, 0.88, 0.68]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "base", "materialLayers": ["base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "crown-volume", "description": "Rounded crown mass with fine strands flowing down and outward.", "evidenceRef": "full-object", "confidence": 0.8}, {"id": "parting-flow", "description": "Subtle crown part with primarily vertical downward flow.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201,154,88,1.0)", "secondaryAlbedo": "rgba(230,193,132,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(230,193,132,1.0)"}, {"position": 1, "color": "rgba(201,154,88,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_crown_1.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["root"] ?? root).add(node_crown_1);
  nodes["crown"] = node_crown_1;
  const mesh_crown_1Geometry = endpoint_crown_1
    ? new THREE.CylinderGeometry(endpoint_crown_1.endRadius, endpoint_crown_1.baseRadius, endpoint_crown_1.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_crown_1) {
    mesh_crown_1Geometry.scale(1.35, 0.88, 0.68);
  }
  const mesh_crown_1 = new THREE.Mesh(
    mesh_crown_1Geometry,
    materialMap["base"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_crown_1.name = "Rounded crown";
  if (endpoint_crown_1) {
    mesh_crown_1.position.copy(endpoint_crown_1.midpoint);
    mesh_crown_1.quaternion.copy(endpoint_crown_1.quaternion);
  }
  mesh_crown_1.castShadow = options.castShadow ?? true;
  mesh_crown_1.receiveShadow = options.receiveShadow ?? true;
  mesh_crown_1.userData.sculptComponent = {"id": "crown", "name": "Rounded crown", "level": "macro", "role": "appendage", "importance": 0.95, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "rounded crown cap with subtle parting flow", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.85, 0.05], "rotation": [0, 0, 0], "scale": [1.35, 0.88, 0.68]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "base", "materialLayers": ["base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "crown-volume", "description": "Rounded crown mass with fine strands flowing down and outward.", "evidenceRef": "full-object", "confidence": 0.8}, {"id": "parting-flow", "description": "Subtle crown part with primarily vertical downward flow.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201,154,88,1.0)", "secondaryAlbedo": "rgba(230,193,132,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(230,193,132,1.0)"}, {"position": 1, "color": "rgba(201,154,88,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_crown_1.add(mesh_crown_1);
  meshes["crown"] = mesh_crown_1;
  colliders["crown"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_crown_1);

  const endpoint_back_curtain_2 = makeAttachmentEndpoint(null);
  const node_back_curtain_2 = new THREE.Group();
  node_back_curtain_2.name = "Central rear curtain__pivot";
  node_back_curtain_2.scale.set(1, 1, 1);
  if (endpoint_back_curtain_2) {
    node_back_curtain_2.position.copy(endpoint_back_curtain_2.start);
    node_back_curtain_2.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_back_curtain_2.position.set(0.0, -0.28, -0.02);
    node_back_curtain_2.rotation.set(0.0, 0.0, 0.0);
  }
  node_back_curtain_2.userData.sculptComponent = {"id": "back-curtain", "name": "Central rear curtain", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "tapered layered rear mass", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, -0.28, -0.02], "rotation": [0, 0, 0], "scale": [1.25, 1.45, 0.58]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "shadow", "materialLayers": ["shadow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "rear-curtain", "description": "Dark layered undersection beneath the highlighted locks.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(118,80,47,1.0)", "secondaryAlbedo": "rgba(89,60,41,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(89,60,41,1.0)"}, {"position": 1, "color": "rgba(118,80,47,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_back_curtain_2.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["root"] ?? root).add(node_back_curtain_2);
  nodes["back-curtain"] = node_back_curtain_2;
  const mesh_back_curtain_2Geometry = endpoint_back_curtain_2
    ? new THREE.CylinderGeometry(endpoint_back_curtain_2.endRadius, endpoint_back_curtain_2.baseRadius, endpoint_back_curtain_2.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_back_curtain_2) {
    mesh_back_curtain_2Geometry.scale(1.25, 1.45, 0.58);
  }
  const mesh_back_curtain_2 = new THREE.Mesh(
    mesh_back_curtain_2Geometry,
    materialMap["shadow"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_back_curtain_2.name = "Central rear curtain";
  if (endpoint_back_curtain_2) {
    mesh_back_curtain_2.position.copy(endpoint_back_curtain_2.midpoint);
    mesh_back_curtain_2.quaternion.copy(endpoint_back_curtain_2.quaternion);
  }
  mesh_back_curtain_2.castShadow = options.castShadow ?? true;
  mesh_back_curtain_2.receiveShadow = options.receiveShadow ?? true;
  mesh_back_curtain_2.userData.sculptComponent = {"id": "back-curtain", "name": "Central rear curtain", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "tapered layered rear mass", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, -0.28, -0.02], "rotation": [0, 0, 0], "scale": [1.25, 1.45, 0.58]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "shadow", "materialLayers": ["shadow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "rear-curtain", "description": "Dark layered undersection beneath the highlighted locks.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(118,80,47,1.0)", "secondaryAlbedo": "rgba(89,60,41,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(89,60,41,1.0)"}, {"position": 1, "color": "rgba(118,80,47,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_back_curtain_2.add(mesh_back_curtain_2);
  meshes["back-curtain"] = mesh_back_curtain_2;
  colliders["back-curtain"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_back_curtain_2);

  const attachment_left_locks_3 = {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_left_locks_3 = makeAttachmentEndpoint(attachment_left_locks_3);
  const node_left_locks_3 = new THREE.Group();
  node_left_locks_3.name = "Left layered wave locks__pivot";
  node_left_locks_3.scale.set(1, 1, 1);
  if (endpoint_left_locks_3) {
    node_left_locks_3.position.copy(endpoint_left_locks_3.start);
    node_left_locks_3.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_left_locks_3.position.set(-0.18, 0.18, 0.28);
    node_left_locks_3.rotation.set(0.0, 0.0, 0.0);
  }
  node_left_locks_3.userData.sculptComponent = {"id": "left-locks", "name": "Left layered wave locks", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.3, 0.9, 0], [-0.78, 0.45, 0.04], [-0.72, -0.1, 0.08], [-0.92, -0.55, 0], [-0.54, -1.05, 0.03]], "radius": 0.16, "radialSegments": 8, "closed": false}}, "parent": "back-curtain", "attachment": {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [-0.18, 0.18, 0.28], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "base", "materialLayers": ["base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "side-waves", "description": "Side locks swell outward at shoulder height and turn through broad S-shaped bends.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201,154,88,1.0)", "secondaryAlbedo": "rgba(230,193,132,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(230,193,132,1.0)"}, {"position": 1, "color": "rgba(201,154,88,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_left_locks_3.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["back-curtain"] ?? root).add(node_left_locks_3);
  nodes["left-locks"] = node_left_locks_3;
  const mesh_left_locks_3Geometry = endpoint_left_locks_3
    ? new THREE.CylinderGeometry(endpoint_left_locks_3.endRadius, endpoint_left_locks_3.baseRadius, endpoint_left_locks_3.length, 16, 6)
    : buildTubeGeometry({"points": [[-0.3, 0.9, 0], [-0.78, 0.45, 0.04], [-0.72, -0.1, 0.08], [-0.92, -0.55, 0], [-0.54, -1.05, 0.03]], "radius": 0.16, "radialSegments": 8, "closed": false});
  if (!endpoint_left_locks_3) {
    mesh_left_locks_3Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_left_locks_3 = new THREE.Mesh(
    mesh_left_locks_3Geometry,
    materialMap["base"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_left_locks_3.name = "Left layered wave locks";
  if (endpoint_left_locks_3) {
    mesh_left_locks_3.position.copy(endpoint_left_locks_3.midpoint);
    mesh_left_locks_3.quaternion.copy(endpoint_left_locks_3.quaternion);
  }
  mesh_left_locks_3.castShadow = options.castShadow ?? true;
  mesh_left_locks_3.receiveShadow = options.receiveShadow ?? true;
  mesh_left_locks_3.userData.sculptComponent = {"id": "left-locks", "name": "Left layered wave locks", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.3, 0.9, 0], [-0.78, 0.45, 0.04], [-0.72, -0.1, 0.08], [-0.92, -0.55, 0], [-0.54, -1.05, 0.03]], "radius": 0.16, "radialSegments": 8, "closed": false}}, "parent": "back-curtain", "attachment": {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [-0.18, 0.18, 0.28], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "base", "materialLayers": ["base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "side-waves", "description": "Side locks swell outward at shoulder height and turn through broad S-shaped bends.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201,154,88,1.0)", "secondaryAlbedo": "rgba(230,193,132,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(230,193,132,1.0)"}, {"position": 1, "color": "rgba(201,154,88,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_left_locks_3.add(mesh_left_locks_3);
  meshes["left-locks"] = mesh_left_locks_3;
  colliders["left-locks"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_left_locks_3);

  const attachment_right_locks_4 = {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_right_locks_4 = makeAttachmentEndpoint(attachment_right_locks_4);
  const node_right_locks_4 = new THREE.Group();
  node_right_locks_4.name = "Right layered wave locks__pivot";
  node_right_locks_4.scale.set(1, 1, 1);
  if (endpoint_right_locks_4) {
    node_right_locks_4.position.copy(endpoint_right_locks_4.start);
    node_right_locks_4.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_right_locks_4.position.set(0.18, 0.18, 0.28);
    node_right_locks_4.rotation.set(0.0, 0.0, 0.0);
  }
  node_right_locks_4.userData.sculptComponent = {"id": "right-locks", "name": "Right layered wave locks", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.3, 0.9, 0], [0.78, 0.45, 0.04], [0.72, -0.1, 0.08], [0.92, -0.55, 0], [0.54, -1.05, 0.03]], "radius": 0.16, "radialSegments": 8, "closed": false}}, "parent": "back-curtain", "attachment": {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0.18, 0.18, 0.28], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "base", "materialLayers": ["base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201,154,88,1.0)", "secondaryAlbedo": "rgba(230,193,132,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(230,193,132,1.0)"}, {"position": 1, "color": "rgba(201,154,88,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_right_locks_4.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["back-curtain"] ?? root).add(node_right_locks_4);
  nodes["right-locks"] = node_right_locks_4;
  const mesh_right_locks_4Geometry = endpoint_right_locks_4
    ? new THREE.CylinderGeometry(endpoint_right_locks_4.endRadius, endpoint_right_locks_4.baseRadius, endpoint_right_locks_4.length, 16, 6)
    : buildTubeGeometry({"points": [[0.3, 0.9, 0], [0.78, 0.45, 0.04], [0.72, -0.1, 0.08], [0.92, -0.55, 0], [0.54, -1.05, 0.03]], "radius": 0.16, "radialSegments": 8, "closed": false});
  if (!endpoint_right_locks_4) {
    mesh_right_locks_4Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_right_locks_4 = new THREE.Mesh(
    mesh_right_locks_4Geometry,
    materialMap["base"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_right_locks_4.name = "Right layered wave locks";
  if (endpoint_right_locks_4) {
    mesh_right_locks_4.position.copy(endpoint_right_locks_4.midpoint);
    mesh_right_locks_4.quaternion.copy(endpoint_right_locks_4.quaternion);
  }
  mesh_right_locks_4.castShadow = options.castShadow ?? true;
  mesh_right_locks_4.receiveShadow = options.receiveShadow ?? true;
  mesh_right_locks_4.userData.sculptComponent = {"id": "right-locks", "name": "Right layered wave locks", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.3, 0.9, 0], [0.78, 0.45, 0.04], [0.72, -0.1, 0.08], [0.92, -0.55, 0], [0.54, -1.05, 0.03]], "radius": 0.16, "radialSegments": 8, "closed": false}}, "parent": "back-curtain", "attachment": {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0.18, 0.18, 0.28], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "base", "materialLayers": ["base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201,154,88,1.0)", "secondaryAlbedo": "rgba(230,193,132,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(230,193,132,1.0)"}, {"position": 1, "color": "rgba(201,154,88,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_right_locks_4.add(mesh_right_locks_4);
  meshes["right-locks"] = mesh_right_locks_4;
  colliders["right-locks"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_right_locks_4);

  const attachment_lower_curls_5 = {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_lower_curls_5 = makeAttachmentEndpoint(attachment_lower_curls_5);
  const node_lower_curls_5 = new THREE.Group();
  node_lower_curls_5.name = "Lower curled ends__pivot";
  node_lower_curls_5.scale.set(1, 1, 1);
  if (endpoint_lower_curls_5) {
    node_lower_curls_5.position.copy(endpoint_lower_curls_5.start);
    node_lower_curls_5.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_lower_curls_5.position.set(0.0, 0.05, 0.34);
    node_lower_curls_5.rotation.set(0.0, 0.0, 0.0);
  }
  node_lower_curls_5.userData.sculptComponent = {"id": "lower-curls", "name": "Lower curled ends", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.5, 0.1, 0], [-0.85, -0.25, 0.03], [-0.45, -0.62, 0.08], [0.08, -0.55, 0.05], [0.52, -0.95, 0], [0.25, -1.3, 0.02]], "radius": 0.13, "radialSegments": 8, "closed": false}}, "parent": "back-curtain", "attachment": {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.05, 0.34], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "lower-curls", "description": "Lower ends form overlapping tapered waves with alternating bends.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_lower_curls_5.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["back-curtain"] ?? root).add(node_lower_curls_5);
  nodes["lower-curls"] = node_lower_curls_5;
  const mesh_lower_curls_5Geometry = endpoint_lower_curls_5
    ? new THREE.CylinderGeometry(endpoint_lower_curls_5.endRadius, endpoint_lower_curls_5.baseRadius, endpoint_lower_curls_5.length, 16, 6)
    : buildTubeGeometry({"points": [[-0.5, 0.1, 0], [-0.85, -0.25, 0.03], [-0.45, -0.62, 0.08], [0.08, -0.55, 0.05], [0.52, -0.95, 0], [0.25, -1.3, 0.02]], "radius": 0.13, "radialSegments": 8, "closed": false});
  if (!endpoint_lower_curls_5) {
    mesh_lower_curls_5Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_lower_curls_5 = new THREE.Mesh(
    mesh_lower_curls_5Geometry,
    materialMap["highlight"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_lower_curls_5.name = "Lower curled ends";
  if (endpoint_lower_curls_5) {
    mesh_lower_curls_5.position.copy(endpoint_lower_curls_5.midpoint);
    mesh_lower_curls_5.quaternion.copy(endpoint_lower_curls_5.quaternion);
  }
  mesh_lower_curls_5.castShadow = options.castShadow ?? true;
  mesh_lower_curls_5.receiveShadow = options.receiveShadow ?? true;
  mesh_lower_curls_5.userData.sculptComponent = {"id": "lower-curls", "name": "Lower curled ends", "level": "meso", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.5, 0.1, 0], [-0.85, -0.25, 0.03], [-0.45, -0.62, 0.08], [0.08, -0.55, 0.05], [0.52, -0.95, 0], [0.25, -1.3, 0.02]], "radius": 0.13, "radialSegments": 8, "closed": false}}, "parent": "back-curtain", "attachment": {"parentId": "back-curtain", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.05, 0.34], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "lower-curls", "description": "Lower ends form overlapping tapered waves with alternating bends.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_lower_curls_5.add(mesh_lower_curls_5);
  meshes["lower-curls"] = mesh_lower_curls_5;
  colliders["lower-curls"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_lower_curls_5);

  const attachment_highlight_1_6 = {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_highlight_1_6 = makeAttachmentEndpoint(attachment_highlight_1_6);
  const node_highlight_1_6 = new THREE.Group();
  node_highlight_1_6.name = "Fine highlight lock 1__pivot";
  node_highlight_1_6.scale.set(1, 1, 1);
  if (endpoint_highlight_1_6) {
    node_highlight_1_6.position.copy(endpoint_highlight_1_6.start);
    node_highlight_1_6.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_highlight_1_6.position.set(0.0, 0.0, 0.4);
    node_highlight_1_6.rotation.set(0.0, 0.0, 0.0);
  }
  node_highlight_1_6.userData.sculptComponent = {"id": "highlight-1", "name": "Fine highlight lock 1", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.48, 0.72, 0], [-0.624, 0.32, 0.03], [-0.6719999999999999, -0.12, 0.06], [-0.528, -0.55, 0.04], [-0.432, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.0, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "strand-highlights", "description": "Thin bright strands trace upper surfaces and preserve the light/dark rhythm.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_1_6.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["crown"] ?? root).add(node_highlight_1_6);
  nodes["highlight-1"] = node_highlight_1_6;
  const mesh_highlight_1_6Geometry = endpoint_highlight_1_6
    ? new THREE.CylinderGeometry(endpoint_highlight_1_6.endRadius, endpoint_highlight_1_6.baseRadius, endpoint_highlight_1_6.length, 16, 6)
    : buildTubeGeometry({"points": [[-0.48, 0.72, 0], [-0.624, 0.32, 0.03], [-0.6719999999999999, -0.12, 0.06], [-0.528, -0.55, 0.04], [-0.432, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false});
  if (!endpoint_highlight_1_6) {
    mesh_highlight_1_6Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_highlight_1_6 = new THREE.Mesh(
    mesh_highlight_1_6Geometry,
    materialMap["highlight"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_highlight_1_6.name = "Fine highlight lock 1";
  if (endpoint_highlight_1_6) {
    mesh_highlight_1_6.position.copy(endpoint_highlight_1_6.midpoint);
    mesh_highlight_1_6.quaternion.copy(endpoint_highlight_1_6.quaternion);
  }
  mesh_highlight_1_6.castShadow = options.castShadow ?? true;
  mesh_highlight_1_6.receiveShadow = options.receiveShadow ?? true;
  mesh_highlight_1_6.userData.sculptComponent = {"id": "highlight-1", "name": "Fine highlight lock 1", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.48, 0.72, 0], [-0.624, 0.32, 0.03], [-0.6719999999999999, -0.12, 0.06], [-0.528, -0.55, 0.04], [-0.432, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.0, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "strand-highlights", "description": "Thin bright strands trace upper surfaces and preserve the light/dark rhythm.", "evidenceRef": "full-object", "confidence": 0.8}], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_1_6.add(mesh_highlight_1_6);
  meshes["highlight-1"] = mesh_highlight_1_6;
  colliders["highlight-1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_highlight_1_6);

  const attachment_highlight_2_7 = {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_highlight_2_7 = makeAttachmentEndpoint(attachment_highlight_2_7);
  const node_highlight_2_7 = new THREE.Group();
  node_highlight_2_7.name = "Fine highlight lock 2__pivot";
  node_highlight_2_7.scale.set(1, 1, 1);
  if (endpoint_highlight_2_7) {
    node_highlight_2_7.position.copy(endpoint_highlight_2_7.start);
    node_highlight_2_7.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_highlight_2_7.position.set(0.0, 0.08, 0.4);
    node_highlight_2_7.rotation.set(0.0, 0.0, 0.0);
  }
  node_highlight_2_7.userData.sculptComponent = {"id": "highlight-2", "name": "Fine highlight lock 2", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.25, 0.72, 0], [-0.325, 0.32, 0.03], [-0.35, -0.12, 0.06], [-0.275, -0.55, 0.04], [-0.225, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.08, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_2_7.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["crown"] ?? root).add(node_highlight_2_7);
  nodes["highlight-2"] = node_highlight_2_7;
  const mesh_highlight_2_7Geometry = endpoint_highlight_2_7
    ? new THREE.CylinderGeometry(endpoint_highlight_2_7.endRadius, endpoint_highlight_2_7.baseRadius, endpoint_highlight_2_7.length, 16, 6)
    : buildTubeGeometry({"points": [[-0.25, 0.72, 0], [-0.325, 0.32, 0.03], [-0.35, -0.12, 0.06], [-0.275, -0.55, 0.04], [-0.225, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false});
  if (!endpoint_highlight_2_7) {
    mesh_highlight_2_7Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_highlight_2_7 = new THREE.Mesh(
    mesh_highlight_2_7Geometry,
    materialMap["highlight"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_highlight_2_7.name = "Fine highlight lock 2";
  if (endpoint_highlight_2_7) {
    mesh_highlight_2_7.position.copy(endpoint_highlight_2_7.midpoint);
    mesh_highlight_2_7.quaternion.copy(endpoint_highlight_2_7.quaternion);
  }
  mesh_highlight_2_7.castShadow = options.castShadow ?? true;
  mesh_highlight_2_7.receiveShadow = options.receiveShadow ?? true;
  mesh_highlight_2_7.userData.sculptComponent = {"id": "highlight-2", "name": "Fine highlight lock 2", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[-0.25, 0.72, 0], [-0.325, 0.32, 0.03], [-0.35, -0.12, 0.06], [-0.275, -0.55, 0.04], [-0.225, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.08, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_2_7.add(mesh_highlight_2_7);
  meshes["highlight-2"] = mesh_highlight_2_7;
  colliders["highlight-2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_highlight_2_7);

  const attachment_highlight_3_8 = {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_highlight_3_8 = makeAttachmentEndpoint(attachment_highlight_3_8);
  const node_highlight_3_8 = new THREE.Group();
  node_highlight_3_8.name = "Fine highlight lock 3__pivot";
  node_highlight_3_8.scale.set(1, 1, 1);
  if (endpoint_highlight_3_8) {
    node_highlight_3_8.position.copy(endpoint_highlight_3_8.start);
    node_highlight_3_8.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_highlight_3_8.position.set(0.0, 0.0, 0.4);
    node_highlight_3_8.rotation.set(0.0, 0.0, 0.0);
  }
  node_highlight_3_8.userData.sculptComponent = {"id": "highlight-3", "name": "Fine highlight lock 3", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.0, 0.72, 0], [0.0, 0.32, 0.03], [0.0, -0.12, 0.06], [0.0, -0.55, 0.04], [0.0, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.0, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_3_8.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["crown"] ?? root).add(node_highlight_3_8);
  nodes["highlight-3"] = node_highlight_3_8;
  const mesh_highlight_3_8Geometry = endpoint_highlight_3_8
    ? new THREE.CylinderGeometry(endpoint_highlight_3_8.endRadius, endpoint_highlight_3_8.baseRadius, endpoint_highlight_3_8.length, 16, 6)
    : buildTubeGeometry({"points": [[0.0, 0.72, 0], [0.0, 0.32, 0.03], [0.0, -0.12, 0.06], [0.0, -0.55, 0.04], [0.0, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false});
  if (!endpoint_highlight_3_8) {
    mesh_highlight_3_8Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_highlight_3_8 = new THREE.Mesh(
    mesh_highlight_3_8Geometry,
    materialMap["highlight"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_highlight_3_8.name = "Fine highlight lock 3";
  if (endpoint_highlight_3_8) {
    mesh_highlight_3_8.position.copy(endpoint_highlight_3_8.midpoint);
    mesh_highlight_3_8.quaternion.copy(endpoint_highlight_3_8.quaternion);
  }
  mesh_highlight_3_8.castShadow = options.castShadow ?? true;
  mesh_highlight_3_8.receiveShadow = options.receiveShadow ?? true;
  mesh_highlight_3_8.userData.sculptComponent = {"id": "highlight-3", "name": "Fine highlight lock 3", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.0, 0.72, 0], [0.0, 0.32, 0.03], [0.0, -0.12, 0.06], [0.0, -0.55, 0.04], [0.0, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.0, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_3_8.add(mesh_highlight_3_8);
  meshes["highlight-3"] = mesh_highlight_3_8;
  colliders["highlight-3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_highlight_3_8);

  const attachment_highlight_4_9 = {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_highlight_4_9 = makeAttachmentEndpoint(attachment_highlight_4_9);
  const node_highlight_4_9 = new THREE.Group();
  node_highlight_4_9.name = "Fine highlight lock 4__pivot";
  node_highlight_4_9.scale.set(1, 1, 1);
  if (endpoint_highlight_4_9) {
    node_highlight_4_9.position.copy(endpoint_highlight_4_9.start);
    node_highlight_4_9.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_highlight_4_9.position.set(0.0, 0.08, 0.4);
    node_highlight_4_9.rotation.set(0.0, 0.0, 0.0);
  }
  node_highlight_4_9.userData.sculptComponent = {"id": "highlight-4", "name": "Fine highlight lock 4", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.22, 0.72, 0], [0.28600000000000003, 0.32, 0.03], [0.308, -0.12, 0.06], [0.24200000000000002, -0.55, 0.04], [0.198, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.08, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_4_9.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["crown"] ?? root).add(node_highlight_4_9);
  nodes["highlight-4"] = node_highlight_4_9;
  const mesh_highlight_4_9Geometry = endpoint_highlight_4_9
    ? new THREE.CylinderGeometry(endpoint_highlight_4_9.endRadius, endpoint_highlight_4_9.baseRadius, endpoint_highlight_4_9.length, 16, 6)
    : buildTubeGeometry({"points": [[0.22, 0.72, 0], [0.28600000000000003, 0.32, 0.03], [0.308, -0.12, 0.06], [0.24200000000000002, -0.55, 0.04], [0.198, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false});
  if (!endpoint_highlight_4_9) {
    mesh_highlight_4_9Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_highlight_4_9 = new THREE.Mesh(
    mesh_highlight_4_9Geometry,
    materialMap["highlight"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_highlight_4_9.name = "Fine highlight lock 4";
  if (endpoint_highlight_4_9) {
    mesh_highlight_4_9.position.copy(endpoint_highlight_4_9.midpoint);
    mesh_highlight_4_9.quaternion.copy(endpoint_highlight_4_9.quaternion);
  }
  mesh_highlight_4_9.castShadow = options.castShadow ?? true;
  mesh_highlight_4_9.receiveShadow = options.receiveShadow ?? true;
  mesh_highlight_4_9.userData.sculptComponent = {"id": "highlight-4", "name": "Fine highlight lock 4", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.22, 0.72, 0], [0.28600000000000003, 0.32, 0.03], [0.308, -0.12, 0.06], [0.24200000000000002, -0.55, 0.04], [0.198, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.08, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_4_9.add(mesh_highlight_4_9);
  meshes["highlight-4"] = mesh_highlight_4_9;
  colliders["highlight-4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_highlight_4_9);

  const attachment_highlight_5_10 = {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_highlight_5_10 = makeAttachmentEndpoint(attachment_highlight_5_10);
  const node_highlight_5_10 = new THREE.Group();
  node_highlight_5_10.name = "Fine highlight lock 5__pivot";
  node_highlight_5_10.scale.set(1, 1, 1);
  if (endpoint_highlight_5_10) {
    node_highlight_5_10.position.copy(endpoint_highlight_5_10.start);
    node_highlight_5_10.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_highlight_5_10.position.set(0.0, 0.0, 0.4);
    node_highlight_5_10.rotation.set(0.0, 0.0, 0.0);
  }
  node_highlight_5_10.userData.sculptComponent = {"id": "highlight-5", "name": "Fine highlight lock 5", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.45, 0.72, 0], [0.5850000000000001, 0.32, 0.03], [0.63, -0.12, 0.06], [0.49500000000000005, -0.55, 0.04], [0.405, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.0, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_5_10.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}};
  (nodes["crown"] ?? root).add(node_highlight_5_10);
  nodes["highlight-5"] = node_highlight_5_10;
  const mesh_highlight_5_10Geometry = endpoint_highlight_5_10
    ? new THREE.CylinderGeometry(endpoint_highlight_5_10.endRadius, endpoint_highlight_5_10.baseRadius, endpoint_highlight_5_10.length, 16, 6)
    : buildTubeGeometry({"points": [[0.45, 0.72, 0], [0.5850000000000001, 0.32, 0.03], [0.63, -0.12, 0.06], [0.49500000000000005, -0.55, 0.04], [0.405, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false});
  if (!endpoint_highlight_5_10) {
    mesh_highlight_5_10Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_highlight_5_10 = new THREE.Mesh(
    mesh_highlight_5_10Geometry,
    materialMap["highlight"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_highlight_5_10.name = "Fine highlight lock 5";
  if (endpoint_highlight_5_10) {
    mesh_highlight_5_10.position.copy(endpoint_highlight_5_10.midpoint);
    mesh_highlight_5_10.quaternion.copy(endpoint_highlight_5_10.quaternion);
  }
  mesh_highlight_5_10.castShadow = options.castShadow ?? true;
  mesh_highlight_5_10.receiveShadow = options.receiveShadow ?? true;
  mesh_highlight_5_10.userData.sculptComponent = {"id": "highlight-5", "name": "Fine highlight lock 5", "level": "micro", "role": "appendage", "importance": 0.7, "confidence": 0.8, "primitive": "tube", "topologyClass": "assembled-solid", "topologyRationale": "Placeholder root blockout; reclassify per Workstream A's decision tree (grimoire/intake/surface_topology.md) once real geometry is authored.", "geometryDescriptor": {"topologyIntent": "smooth organic tapered hair lock", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "smooth vertex normals", "tubePath": {"points": [[0.45, 0.72, 0], [0.5850000000000001, 0.32, 0.03], [0.63, -0.12, 0.06], [0.49500000000000005, -0.55, 0.04], [0.405, -0.9, 0]], "radius": 0.035, "radialSegments": 8, "closed": false}}, "parent": "crown", "attachment": {"parentId": "crown", "parentSocket": "hair-volume", "localStart": [0, 0.45, 0], "localEnd": [0, -0.45, 0], "contactType": "overlap", "embedDepth": 0.08, "overlap": 0.12, "gapTolerance": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.8}, "transform": {"position": [0, 0.0, 0.4], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "base"}}, "material": "highlight", "materialLayers": ["highlight"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.18, "microRoughness": 0.07, "bumpAmplitude": 0.018, "normalPattern": "longitudinal fiber ridges", "displacementPattern": "none", "occlusionPattern": "dark narrow grooves between overlapping locks", "edgeWearPattern": "none", "notes": "Procedural lock grooves keep shape readable under color changes."}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "form", "colorMaterialRecipe": {"dominantAlbedo": "rgba(229,192,120,1.0)", "secondaryAlbedo": "rgba(243,216,158,1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75, "colorGradient": {"type": "linear", "stops": [{"position": 0, "color": "rgba(243,216,158,1.0)"}, {"position": 1, "color": "rgba(229,192,120,1.0)"}]}, "evidenceRefs": ["full-object"], "notes": "Arbitrary user color replaces hue in the browser while this material group keeps its relative luminance."}};
  node_highlight_5_10.add(mesh_highlight_5_10);
  meshes["highlight-5"] = mesh_highlight_5_10;
  colliders["highlight-5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_highlight_5_10);

  root.userData.sculptRuntime = { nodes, meshes, sockets, colliders, destructionGroups } satisfies ProceduralModelRuntime;
  root.userData.lookDevTargets = {"qualityPriority": "balanced", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": false, "targetThreshold": 0.7, "stopOnLowConfidence": true, "acceptedLimitation": "Full scene includes lighting, background and baked highlights; extraction would mislead a freely recolorable material."}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"], "realLightsRequired": true}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  root.userData.actionReadiness = {
    note: 'Use root.userData.sculptRuntime.nodes for transforms, sockets for attachments, colliders for physics proxies, and destructionGroups for breakable sets.',
  };
  return root;
}

export function createStylizedLongWavyHairstyleLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Stylized long wavy hairstyle look-dev lights";
  const hemi = new THREE.HemisphereLight(
    mode === 'reference' ? 0xfff0d6 : 0xf2f4ff,
    0x363b42,
    mode === 'grazing' ? 0.28 : mode === 'reference' ? 0.72 : 0.85,
  );
  lights.add(hemi);
  const key = new THREE.DirectionalLight(
    mode === 'reference' ? 0xffcf8a : 0xfff4e8,
    mode === 'grazing' ? 4.2 : mode === 'reference' ? 2.6 : 2.15,
  );
  if (mode === 'grazing') key.position.set(7.5, 1.1, 4.0);
  else if (mode === 'reference') key.position.set(-4.5, 7.5, 5.0);
  else key.position.set(-4.0, 6.0, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.018;
  key.shadow.radius = 7;
  key.shadow.blurSamples = 24;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 2.6;
  key.shadow.camera.bottom = -2.6;
  key.shadow.camera.updateProjectionMatrix();
  lights.add(key);
  const fill = new THREE.DirectionalLight(0xa8c4ff, mode === 'grazing' ? 0.12 : 0.42);
  fill.position.set(4.0, 3.0, 3.5);
  lights.add(fill);
  const rim = new THREE.DirectionalLight(0xfff1c4, mode === 'grazing' ? 0.28 : 0.85);
  rim.position.set(0.5, 4.5, -6.0);
  lights.add(rim);
  lights.userData.reviewMode = mode;
  lights.userData.lightingFromPhoto = ["neutral studio key light from upper-left; soft fill; exposure balanced; tone mapping ACES filmic", "broad rim light from behind to separate outer curls from background", "soft contact shadow between overlapping locks; ambient occlusion in narrow strand grooves"];
  lights.userData.lookDevTargets = {"qualityPriority": "balanced", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": false, "targetThreshold": 0.7, "stopOnLowConfidence": true, "acceptedLimitation": "Full scene includes lighting, background and baked highlights; extraction would mislead a freely recolorable material."}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"], "realLightsRequired": true}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  return lights;
}

// PBR materials (clearcoat/iridescence/transmission/anisotropy) need an environment
// map to visually behave as intended — call this once per renderer and assign the
// result to scene.environment before rendering. No external HDR asset required.
export function createStylizedLongWavyHairstyleEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return texture;
}

// Plan 1.3 §3.2 — auto-framing by bounding box. The Divine Eye can only compare a
// render to the reference if the object is FRAMED consistently (an object framed
// differently scores as wrong even when its shape is right). This positions the camera
// deterministically from the object's bounding box so it fills the frame at a stable
// margin, and sets near/far to the object scale. Call after adding the model to the
// scene, and again on resize (after updating camera.aspect).
export function frameStylizedLongWavyHairstyleCamera(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  options: { margin?: number; azimuthDeg?: number; elevationDeg?: number } = {},
): void {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const margin = options.margin ?? 1.15;
  const maxDim = Math.max(size.x, size.y, size.z) * margin;
  const fov = (camera.fov * Math.PI) / 180;
  // distance so the largest object dimension fits vertically in the frame
  const distance = (maxDim / 2) / Math.tan(fov / 2);
  const az = ((options.azimuthDeg ?? 0) * Math.PI) / 180;
  const el = ((options.elevationDeg ?? 0) * Math.PI) / 180;
  const dir = new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  );
  camera.position.copy(center).addScaledVector(dir, distance);
  camera.near = Math.max(0.01, distance - maxDim);
  camera.far = distance + maxDim * 2;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

// Plan 1.3 §3.2c — PRESENTATION composer (DOF + bloom). CRITICAL (R-POSTFX): this is
// for the showcase/hero render ONLY. The Divine Eye's EVALUATION render MUST use a
// plain renderer with NO composer — bloom blows highlights and DOF blurs edges, which
// would corrupt the deterministic IoU/DCD/edge/blowout signals. Enable dof/bloom ONLY
// when the reference photo actually exhibits them (detect_reference_effects.py authorizes).
export function createStylizedLongWavyHairstylePresentationComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  options: { dof?: boolean; bloom?: boolean; bloomStrength?: number; dofFocus?: number; dofAperture?: number } = {},
): EffectComposer {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (options.dof) {
    composer.addPass(new BokehPass(scene, camera, {
      focus: options.dofFocus ?? 10.0,
      aperture: options.dofAperture ?? 0.0002,
      maxblur: 0.01,
    }));
  }
  if (options.bloom) {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    composer.addPass(new UnrealBloomPass(size, options.bloomStrength ?? 0.4, 0.4, 0.85));
  }
  return composer;
}

export function configureStylizedLongWavyHairstyleRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createStylizedLongWavyHairstyleInspectControls(
  camera: THREE.Camera,
  domElement: HTMLElement,
): OrbitControls {
  // View-dependent finishes only read correctly once the user orbits — their color
  // comes from the environment reflection, not albedo, so free rotation matters here.
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.minDistance = 1.0;
  controls.maxDistance = 8.0;
  controls.autoRotate = false;
  return controls;
}
