# Reference image analysis: long wavy hair

Reference: `capelli .jpg`, 1080 × 1350 JPEG. Intended use: browser-based, real-time color preview for a hair salon. Build target: a stylized standalone hairstyle prop, not a likeness reconstruction of the person or a photoreal wig.

## Observations

- The image is a salon photograph with one dominant target: long hair seen from the back, on a head/upper torso.
- Silhouette: an oval crown tapers into shoulder-length-to-mid-back hair; the bottom outline is irregular and broken into broad S-shaped curls.
- Macro: crown/cap volume, left and right side sections, a central rear curtain, and several overlapping lower curls. The upper head is rounded; the lower hair forms a wider, layered mass.
- Meso: long vertical locks flow from the crown, curve outward around the shoulders, then turn inward/outward through large waves. Individual strands create narrow highlight lines over larger locks.
- Relationships: the crown sits above and feeds the rear curtain; side locks overlap the curtain; lower curls overlap the shoulders and one another. A hidden head/face, scalp, and all front and side views are occluded.
- Material: hair is non-metallic, mostly satin with thin bright highlights. The original base has warm blonde and light-gold areas, medium brown lowlights, and dark narrow separations. Studio lighting is baked into the photo and must not be treated as geometry.
- Distinguishing features: long length, center-back parting/flow, strongly wavy ends, layered golden highlights and darker underlayers.
- Uncertainty: only one rear view; no exact head dimensions, strand topology, front hairline, scalp, or unseen sides can be inferred. A real-time procedural model should therefore be an approximate stylized preview and should expose hue as a material parameter rather than claiming salon-grade color prediction.

## Suitability decision

Conditional: the photograph is a scene and not a clean isolated model reference, but the target hair is large, clear, and has a readable silhouette. Reconstruct only the hairstyle as a stylized browser prop from a rear-facing camera. Keep the photo available as the source preview if the 3D approximation cannot preserve texture-level fidelity. The full 3D turntable and color picker are demonstrations, not a guarantee of real-world dye results.

## Quality contract

- Reproduce the rear-view oval crown, layered curtain, shoulder-width mass, and large S-wave locks.
- Use separate base, midtone, and highlight strands; color changes affect all hair materials coherently while preserving value variation.
- Provide a full-range HTML color input plus a few quick preset swatches; display the chosen HEX value.
- Include orbit/drag and reset controls, an accessible keyboard-operable color control, responsive sizing, and reduced-motion-safe defaults.
- Render reference and model side-by-side for manual comparison. The rear silhouette and overall curl arrangement must read as long layered waves; front/hidden geometry may remain inferred.
- Performance: low draw-call count, moderate geometry, render only in browser client; dispose the renderer on unmount.

## Known limitations

The photo contains salon background, skin/clothing, and lighting. It is not a clean hair mask or multi-view scan. Generated geometry will be a stylized approximation. A 3D shader color option lets users experiment with arbitrary RGB colors; it does not calculate bleaching lift, color mixing, or predict actual dye on a client's hair.
