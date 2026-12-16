// ---------------------------------------------------------------------------
// Every Babylon.js import the game uses, in one place.
//
// Deep imports keep the bundle to what the game actually touches (the full
// @babylonjs/core barrel is several MB). The side-effect imports below are the
// ones Babylon needs registered before a feature works — forget one and the
// feature silently does nothing (shadows that never render, a glow layer that
// draws nothing), which is why they live here and nowhere else.
// ---------------------------------------------------------------------------

import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import "@babylonjs/core/Rendering/depthRendererSceneComponent";
import "@babylonjs/core/Rendering/geometryBufferRendererSceneComponent";
import "@babylonjs/core/Rendering/prePassRendererSceneComponent";
import "@babylonjs/core/Particles/particleSystemComponent";
import "@babylonjs/core/Animations/animatable";
import "@babylonjs/core/Materials/Textures/Loaders/envTextureLoader";
import "@babylonjs/core/Materials/Textures/Loaders/hdrTextureLoader";
import "@babylonjs/core/Meshes/thinInstanceMesh";
// Mesh.renderOutline: the ink line that keeps a fighter legible against a
// bright horizon or a wall its own colour.
import "@babylonjs/core/Rendering/outlineRenderer";
import "@babylonjs/core/Rendering/outlineRenderer";
import "@babylonjs/core/Culling/ray";
import { registerBuiltInLoaders } from "@babylonjs/loaders/dynamic";

registerBuiltInLoaders();

export { Engine } from "@babylonjs/core/Engines/engine";
export { Scene } from "@babylonjs/core/scene";
export { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
export { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
export { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
export { PointLight } from "@babylonjs/core/Lights/pointLight";
export { SpotLight } from "@babylonjs/core/Lights/spotLight";
export { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
export { CascadedShadowGenerator } from "@babylonjs/core/Lights/Shadows/cascadedShadowGenerator";
export { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
export { Mesh } from "@babylonjs/core/Meshes/mesh";
export type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
export { TransformNode } from "@babylonjs/core/Meshes/transformNode";
export { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
export { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
export type { Material } from "@babylonjs/core/Materials/material";
export { Texture } from "@babylonjs/core/Materials/Textures/texture";
export { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
export { HDRCubeTexture } from "@babylonjs/core/Materials/Textures/hdrCubeTexture";
export { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
export { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
export { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
export { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
export { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
export { SharpenPostProcess } from "@babylonjs/core/PostProcesses/sharpenPostProcess";
export { FSR1RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/fsr1RenderingPipeline";
export { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
export { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
export { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
export { AnimationGroupMask, AnimationGroupMaskMode } from "@babylonjs/core/Animations/animationGroupMask";
export type { AssetContainer } from "@babylonjs/core/assetContainer";
export { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
export { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
export { EngineInstrumentation } from "@babylonjs/core/Instrumentation/engineInstrumentation";
export { Vector3, Matrix, Quaternion } from "@babylonjs/core/Maths/math.vector";
export { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
export { Viewport } from "@babylonjs/core/Maths/math.viewport";
export type { Skeleton } from "@babylonjs/core/Bones/skeleton";
export type { Bone } from "@babylonjs/core/Bones/bone";
export type { Node } from "@babylonjs/core/node";
export { BoundingInfo } from "@babylonjs/core/Culling/boundingInfo";
export type { InstantiatedEntries } from "@babylonjs/core/assetContainer";
