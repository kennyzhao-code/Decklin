"use client";

import React, { useMemo, useRef, useEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PitchAsset, PitchSlide } from "@/lib/pitch-data";

interface SpatialStageRigProps {
  slides: PitchSlide[];
  assets: PitchAsset[];
  activeSlideIndex: number;
  activeAssetId: string | null;
  uploadSignal?: number;
  darkStage?: boolean;
  onSelectSlide?: (index: number) => void;
}

function createSlideTexture(
  slide: PitchSlide,
  isActive: boolean,
  darkStage: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 400;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const bg = darkStage ? "#111111" : "#FFFFFF";
  const fg = darkStage ? "#FFFFFF" : "#0A0A0A";
  const muted = darkStage ? "#737373" : "#737373";
  const rule = darkStage ? "#2E2E2E" : "#D4D4D4";
  const accent = "#0047FF";

  // Flat background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer crisp border
  ctx.strokeStyle = isActive ? accent : fg;
  ctx.lineWidth = isActive ? 6 : 3;
  ctx.strokeRect(1.5, 1.5, canvas.width - 3, canvas.height - 3);

  // Top index bar
  ctx.fillStyle = isActive ? accent : darkStage ? "#1A1A1A" : "#F5F5F5";
  ctx.fillRect(4, 4, canvas.width - 8, 52);

  ctx.fillStyle = isActive ? "#FFFFFF" : fg;
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText(`SLIDE ${slide.code}`, 24, 37);

  ctx.font = '500 17px "JetBrains Mono", monospace';
  ctx.fillText(slide.section, 168, 37);

  // Hairline below header
  ctx.fillStyle = isActive ? accent : rule;
  ctx.fillRect(0, 56, canvas.width, 2);

  // Main headline wrapped left-aligned
  ctx.fillStyle = fg;
  ctx.font = '700 30px "Space Grotesk", sans-serif';
  const words = slide.title.split(" ");
  let line = "";
  let y = 116;
  const maxWidth = canvas.width - 64;

  for (let i = 0; i < words.length; i++) {
    const testLine = line + words[i] + " ";
    if (ctx.measureText(testLine).width > maxWidth && i > 0) {
      ctx.fillText(line.trim(), 32, y);
      line = words[i] + " ";
      y += 38;
      if (y > 210) break;
    } else {
      line = testLine;
    }
  }
  if (y <= 210) {
    ctx.fillText(line.trim(), 32, y);
  }

  // Architectural metric/bullet bars
  ctx.fillStyle = rule;
  ctx.fillRect(32, 244, canvas.width - 64, 2);

  for (let b = 0; b < 3; b++) {
    const rowY = 272 + b * 34;
    ctx.fillStyle = b === 0 && isActive ? accent : fg;
    ctx.fillRect(32, rowY, 10, 10);

    ctx.fillStyle = muted;
    const barW = b === 0 ? 420 : b === 1 ? 340 : 280;
    ctx.fillRect(56, rowY + 2, barW, 6);
  }

  // Linked asset indicator in bottom-right
  if (slide.linkedAssetId) {
    ctx.fillStyle = accent;
    ctx.fillRect(canvas.width - 196, canvas.height - 44, 172, 28);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText("ASSET CUE LINKED", canvas.width - 182, canvas.height - 25);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createAssetTexture(asset: PitchAsset, isOpen: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 400;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = "#0A0A0A";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = isOpen ? "#0047FF" : "#525252";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

  // Header bar in Cobalt
  ctx.fillStyle = "#0047FF";
  ctx.fillRect(6, 6, canvas.width - 12, 54);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.fillText(`ASSET // ${asset.key.toUpperCase()}`, 24, 39);

  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText(asset.kind.toUpperCase(), canvas.width - 148, 39);

  // Asset title
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 26px "Space Grotesk", sans-serif';
  ctx.fillText(asset.title.slice(0, 38), 28, 106);

  // Draw crisp tabular grid or trace rows
  const startY = 136;
  const rows = 5;
  const cols = asset.kind === "spreadsheet" ? 5 : 2;
  const cellW = (canvas.width - 56) / cols;
  const cellH = 42;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 28 + c * cellW;
      const y = startY + r * cellH;
      ctx.strokeStyle = "#2E2E2E";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, cellW, cellH);

      if (r === 0) {
        ctx.fillStyle = "#1F1F1F";
        ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);
      }

      ctx.fillStyle = c === cols - 1 && r > 0 ? "#0047FF" : "#A3A3A3";
      ctx.fillRect(x + 12, y + 17, Math.max(24, cellW * 0.55), 8);
    }
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText(`VOICE TRIGGER: "${asset.voiceAliases[0] ?? asset.key}"`, 28, 376);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

interface SlidePlaneProps {
  slide: PitchSlide;
  index: number;
  activeSlideIndex: number;
  hasActiveAsset: boolean;
  uploadAge: React.MutableRefObject<number>;
  darkStage: boolean;
  onSelect?: (idx: number) => void;
}

function SlidePlane({
  slide,
  index,
  activeSlideIndex,
  hasActiveAsset,
  uploadAge,
  darkStage,
  onSelect,
}: SlidePlaneProps) {
  const groupRef = useRef<THREE.Group>(null);
  const isActive = index === activeSlideIndex && !hasActiveAsset;

  const texture = useMemo(
    () => createSlideTexture(slide, isActive, darkStage),
    [slide, isActive, darkStage]
  );

  useEffect(() => {
    return () => texture.dispose();
  }, [texture]);

  const planeGeo = useMemo(() => new THREE.PlaneGeometry(3.52, 2.2), []);
  const edgesGeo = useMemo(() => new THREE.EdgesGeometry(planeGeo), [planeGeo]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const rel = index - activeSlideIndex;

    // Spatial deck arrangement: active slide steps forward, past slides tuck left-low, upcoming slides stack behind right-up
    let targetX = rel * 0.42;
    let targetY = -rel * 0.22;
    let targetZ = -Math.abs(rel) * 0.65;
    let targetRotY = rel === 0 ? -0.14 : -0.26;
    let targetRotX = 0.06;

    if (rel < 0) {
      targetX = rel * 1.15 - 0.8;
      targetY = rel * 0.35 - 0.3;
      targetZ = rel * 0.9 - 0.8;
    } else if (rel === 0) {
      targetX = -0.18;
      targetY = 0.08;
      targetZ = 0.55;
    }

    // Rack back when an external asset plane is summoned onto stage
    if (hasActiveAsset) {
      targetX -= 1.05;
      targetZ -= 1.35;
      targetRotY = -0.36;
    }

    // Upload ingestion drop-in wave
    const age = uploadAge.current;
    const delay = index * 0.07;
    if (age < 1.1) {
      const localT = Math.max(0, (age - delay) / 0.55);
      if (localT < 1) {
        const dropOffset = (1 - localT) * (1 - localT) * 4.2;
        targetY += dropOffset;
        targetRotX -= (1 - localT) * 0.65;
      }
    }

    const speed = 7.5;
    groupRef.current.position.x = THREE.MathUtils.damp(
      groupRef.current.position.x,
      targetX,
      speed,
      delta
    );
    groupRef.current.position.y = THREE.MathUtils.damp(
      groupRef.current.position.y,
      targetY,
      speed,
      delta
    );
    groupRef.current.position.z = THREE.MathUtils.damp(
      groupRef.current.position.z,
      targetZ,
      speed,
      delta
    );
    groupRef.current.rotation.y = THREE.MathUtils.damp(
      groupRef.current.rotation.y,
      targetRotY,
      speed,
      delta
    );
    groupRef.current.rotation.x = THREE.MathUtils.damp(
      groupRef.current.rotation.x,
      targetRotX,
      speed,
      delta
    );
  });

  return (
    <group
      ref={groupRef}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(index);
      }}
    >
      <mesh geometry={planeGeo}>
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <lineSegments geometry={edgesGeo}>
        <lineBasicMaterial
          color={isActive ? "#0047FF" : darkStage ? "#525252" : "#0A0A0A"}
        />
      </lineSegments>
    </group>
  );
}

interface AssetPlaneProps {
  asset: PitchAsset;
  index: number;
  isOpen: boolean;
}

function AssetPlane({ asset, index, isOpen }: AssetPlaneProps) {
  const groupRef = useRef<THREE.Group>(null);
  const texture = useMemo(
    () => createAssetTexture(asset, isOpen),
    [asset, isOpen]
  );

  useEffect(() => {
    return () => texture.dispose();
  }, [texture]);

  const planeGeo = useMemo(() => new THREE.PlaneGeometry(3.68, 2.3), []);
  const edgesGeo = useMemo(() => new THREE.EdgesGeometry(planeGeo), [planeGeo]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;

    // Docked in right-hand standby bay until voice-triggered onto foreground stage
    const targetX = isOpen ? 0.25 : 2.95 + index * 0.22;
    const targetY = isOpen ? 0.02 : 0.85 - index * 0.45;
    const targetZ = isOpen ? 1.35 : -1.4 - index * 0.35;
    const targetRotY = isOpen ? -0.08 : -0.48;
    const targetScale = isOpen ? 1 : 0.56;

    const speed = 8.0;
    groupRef.current.position.x = THREE.MathUtils.damp(
      groupRef.current.position.x,
      targetX,
      speed,
      delta
    );
    groupRef.current.position.y = THREE.MathUtils.damp(
      groupRef.current.position.y,
      targetY,
      speed,
      delta
    );
    groupRef.current.position.z = THREE.MathUtils.damp(
      groupRef.current.position.z,
      targetZ,
      speed,
      delta
    );
    groupRef.current.rotation.y = THREE.MathUtils.damp(
      groupRef.current.rotation.y,
      targetRotY,
      speed,
      delta
    );
    const nextScale = THREE.MathUtils.damp(
      groupRef.current.scale.x,
      targetScale,
      speed,
      delta
    );
    groupRef.current.scale.setScalar(nextScale);
  });

  return (
    <group ref={groupRef}>
      <mesh geometry={planeGeo}>
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <lineSegments geometry={edgesGeo}>
        <lineBasicMaterial color={isOpen ? "#0047FF" : "#525252"} />
      </lineSegments>
    </group>
  );
}

function ArchitecturalGridScene({
  slides,
  assets,
  activeSlideIndex,
  activeAssetId,
  uploadSignal = 0,
  darkStage = false,
  onSelectSlide,
}: SpatialStageRigProps) {
  const uploadAge = useRef(10);

  useEffect(() => {
    if (uploadSignal > 0) {
      uploadAge.current = 0;
    }
  }, [uploadSignal]);

  useFrame((_, delta) => {
    if (uploadAge.current < 10) {
      uploadAge.current += delta;
    }
  });

  const hasActiveAsset = Boolean(activeAssetId);

  return (
    <group>
      {/* Crisp architectural baseline floor grid */}
      <gridHelper
        args={[
          14,
          14,
          darkStage ? "#262626" : "#0A0A0A",
          darkStage ? "#1C1C1C" : "#E5E5E5",
        ]}
        position={[0, -1.65, -0.5]}
      />

      {/* Active stage registration axis in Cobalt */}
      <mesh position={[-0.18, -1.64, 0.55]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.8, 0.03]} />
        <meshBasicMaterial color="#0047FF" />
      </mesh>

      {slides.map((slide, idx) => (
        <SlidePlane
          key={slide.id}
          slide={slide}
          index={idx}
          activeSlideIndex={activeSlideIndex}
          hasActiveAsset={hasActiveAsset}
          uploadAge={uploadAge}
          darkStage={darkStage}
          onSelect={onSelectSlide}
        />
      ))}

      {assets.slice(0, 3).map((asset, idx) => (
        <AssetPlane
          key={asset.id}
          asset={asset}
          index={idx}
          isOpen={asset.id === activeAssetId}
        />
      ))}
    </group>
  );
}

export function SpatialStageRig(props: SpatialStageRigProps) {
  const bg = props.darkStage ? "#0A0A0A" : "#FFFFFF";

  return (
    <div className="relative h-full w-full select-none overflow-hidden bg-inherit">
      <Canvas
        orthographic
        dpr={[1, 2]}
        camera={{ position: [0.6, 0.55, 6.5], zoom: 86, near: 0.1, far: 50 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <color attach="background" args={[bg]} />
        <ArchitecturalGridScene {...props} />
      </Canvas>
    </div>
  );
}
