# Mudra prototype asset and license registry

| Asset | Origin | License / use | Notes |
|---|---|---|---|
| Anatomical right-hand master mesh | [Innerscene: Posable anatomical right hand](https://www.innerscene.com/tools/library/3d-parts/posable-anatomical-right-hand-f6098b4f), original model from MakeHuman/MPFB CC0 base; mirrored download copy from [AI-EMG-Model](https://github.com/Darshan-U-P/AI-EMG-Model/blob/main/static/models/hand-posable.glb) | CC0 / public domain according to the original asset page; use, modify, and redistribute, including commercial use. No attribution required, but attribution is retained here. | 495 KB GLB, 16 named skin-weighted bones, integrated skin material. The unreflected bundled mesh was verified visually as left-handed; Studio mirrors it for the right hand. The source catalog attribution is unchanged. Asset is included as base64 text at `mudra/assets/hand-posable.glb.b64` and decoded locally by the viewer. Source constraints do not guarantee collision-free poses. |
| Three.js runtime 0.180.0 | jsDelivr CDN, npm package `three` | MIT | External free CDN dependency; no paid API. See https://github.com/mrdoob/three.js/blob/dev/LICENSE |
| Di Mu source drawing | VVBS post, https://blog.shenlun.org/2014/10/mudra-bodhisattva-di-mu/ | Publisher-hosted image; rights not separately asserted here | External image is displayed from source. No local copy or redistribution. Attribution is shown in the Reference view. |
| Mudra catalog listing | https://www.shenlun.org/lainnya/download/mudra/ | Link/reference metadata only | Listing includes the Di Mu handprint entry. |

The imported hand asset is anatomical and skin-textured but remains a visualization model, not a medical reference. Its joint range constraints are applied in this app; combined poses can still cause mesh intersections. No Di Mu pose has been inferred from the model's bind pose.
