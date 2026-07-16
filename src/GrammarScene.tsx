import { Html, OrbitControls, QuadraticBezierLine } from '@react-three/drei'
import { Canvas, type ThreeEvent, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Color, Vector3 } from 'three'
import type { SceneModel } from './grammar-model'

export type CameraCommand = { name: 'overview' | 'clause' | 'scope' | 'fit' | 'reset'; serial: number }

function CameraRig({ scene, command, selectedId }: { scene: SceneModel; command: CameraCommand; selectedId: string }) {
  const { camera, invalidate } = useThree()
  useEffect(() => {
    const selected = scene.nodes.find((node) => node.sourceId === selectedId)
    const center = selected?.position || { x: (scene.bounds.min.x + scene.bounds.max.x) / 2, y: 0.6, z: (scene.bounds.min.z + scene.bounds.max.z) / 2 }
    const width = Math.max(8, scene.bounds.max.x - scene.bounds.min.x)
    const depth = Math.max(5, scene.bounds.max.z - scene.bounds.min.z)
    const positions = {
      overview: [center.x, Math.min(14, 7 + depth * 0.45), center.z + Math.min(16, 9 + width * 0.12)],
      clause: [center.x, center.y + 4.2, center.z + 7],
      scope: [center.x + 2.5, center.y + 5.5, center.z + 5.5],
      fit: [center.x, Math.min(17, 8 + depth * 0.5), center.z + Math.min(20, 10 + width * 0.16)],
      reset: [0, 8, 11],
    } satisfies Record<CameraCommand['name'], [number, number, number]>
    camera.position.set(...positions[command.name])
    camera.lookAt(center.x, center.y, center.z)
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, command, invalidate, scene, selectedId])
  return null
}

function Terrace({ scene, selectedId, onSelect }: { scene: SceneModel; selectedId: string; onSelect: (id: string) => void }) {
  const labelIds = useMemo(() => new Set([...scene.visibleLabelIds, selectedId]), [scene.visibleLabelIds, selectedId])
  return <>
    <ambientLight intensity={1.5}/>
    <directionalLight position={[4, 9, 7]} intensity={1.8}/>
    <gridHelper args={[40, 40, '#343b4e', '#252a38']} position={[0, -0.16, -3]}/>
    {scene.nodes.filter((node) => node.visible).map((node) => <mesh key={node.id} position={[node.position.x, node.position.y, node.position.z]} scale={[node.size.x, node.size.y, node.size.z]} onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect(node.sourceId) }}>
      <boxGeometry args={[1, 1, 1]}/>
      <meshStandardMaterial color={new Color(node.color)} emissive={selectedId === node.sourceId ? new Color(node.color) : new Color('#000000')} emissiveIntensity={selectedId === node.sourceId ? 0.35 : 0} roughness={0.7} metalness={0.05}/>
      {labelIds.has(node.sourceId) && <Html center position={[0, .85, 0]} distanceFactor={11} className={`scene-label ${selectedId === node.sourceId ? 'selected' : ''}`}><button type="button" onClick={(event) => { event.stopPropagation(); onSelect(node.sourceId) }}><span>{node.labelEn}</span><small lang="ja">{node.labelJa}</small></button></Html>}
    </mesh>)}
    {scene.bridges.map((bridge) => {
      const start = new Vector3(bridge.start.x, bridge.start.y + .18, bridge.start.z)
      const end = new Vector3(bridge.end.x, bridge.end.y + .18, bridge.end.z)
      const mid = start.clone().lerp(end, .5).add(new Vector3(0, Math.max(.5, start.distanceTo(end) * .16), 0))
      return <QuadraticBezierLine key={bridge.id} start={start} end={end} mid={mid} color={bridge.color} lineWidth={1.3}/>
    })}
  </>
}

export default function GrammarScene({ scene, selectedId, onSelect, cameraCommand, onContextLost }: { scene: SceneModel; selectedId: string; onSelect: (id: string) => void; cameraCommand: CameraCommand; onContextLost: () => void }) {
  return <Canvas className="grammar-canvas" aria-label="Three dimensional grammar landscape / 3D文法ランドスケープ" frameloop="demand" dpr={[1, 1.5]} camera={{ position: [0, 8, 11], fov: 44, near: .1, far: 120 }} gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }} onCreated={({ gl }) => {
    gl.setClearColor('#171b26')
    gl.domElement.addEventListener('webglcontextlost', (event) => { event.preventDefault(); onContextLost() }, { once: true })
  }} onPointerMissed={() => onSelect('')}>
    <CameraRig scene={scene} command={cameraCommand} selectedId={selectedId}/>
    <Terrace scene={scene} selectedId={selectedId} onSelect={onSelect}/>
    <OrbitControls makeDefault enableZoom={false} enablePan={false} autoRotate={false} minPolarAngle={Math.PI * .18} maxPolarAngle={Math.PI * .48} minAzimuthAngle={-Math.PI * .34} maxAzimuthAngle={Math.PI * .34}/>
  </Canvas>
}
