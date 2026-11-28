"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface UploadIngestionCanvasProps {
  isDragActive: boolean;
  ingestionCount: number;
  slideCount: number;
  sourceFormat: string;
}

function IngestSheet({
  index,
  total,
  isDragActive,
  burstClock,
}: {
  index: number;
  total: number;
  isDragActive: boolean;
  burstClock: React.MutableRefObject<number>;
}) {
  const meshRef = useRef<THREE.Group>(null);
  const geo = useMemo(() => new THREE.PlaneGeometry(2.3, 1.45), []);
  const edges = useMemo(() => new THREE.EdgesGeometry(geo), [geo]);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    const t = burstClock.current;
    const normalizedIdx = index - (total - 1) / 2;

    let targetX = normalizedIdx * (isDragActive ? 0.36 : 0.16);
    let targetY = normalizedIdx * (isDragActive ? 0.16 : 0.08);
    let targetZ = -index * 0.18;
    let targetRotX = isDragActive ? -0.42 : -0.25;
    let targetRotY = isDragActive ? 0.45 : 0.32;
    let targetRotZ = isDragActive ? normalizedIdx * 0.05 : 0;

    const stagger = index * 0.055;
    const local = t - stagger;
    if (t < 1.35) {
      if (local < 0) {
        targetY += 3.4;
        targetRotX = -1.1;
      } else if (local < 0.45) {
        const p = local / 0.45;
        targetY += (1 - p) * 2.6;
        targetX = normalizedIdx * 0.58;
        targetRotZ = normalizedIdx * 0.12;
      } else if (local < 0.95) {
        targetX = normalizedIdx * 0.42;
        targetY = normalizedIdx * 0.14;
      }
    }

    const damp = 9.0;
    meshRef.current.position.x = THREE.MathUtils.damp(
      meshRef.current.position.x,
      targetX,
      damp,
      delta
    );
    meshRef.current.position.y = THREE.MathUtils.damp(
      meshRef.current.position.y,
      targetY,
      damp,
      delta
    );
    meshRef.current.position.z = THREE.MathUtils.damp(
      meshRef.current.position.z,
      targetZ,
      damp,
      delta
    );
    meshRef.current.rotation.x = THREE.MathUtils.damp(
      meshRef.current.rotation.x,
      targetRotX,
      damp,
      delta
    );
    meshRef.current.rotation.y = THREE.MathUtils.damp(
      meshRef.current.rotation.y,
      targetRotY,
      damp,
      delta
    );
    meshRef.current.rotation.z = THREE.MathUtils.damp(
      meshRef.current.rotation.z,
      targetRotZ,
      damp,
      delta
    );
  });

  const isFront = index === 0;

  return (
    <group ref={meshRef}>
      <mesh geometry={geo}>
        <meshBasicMaterial color={isFront ? "#FFFFFF" : "#F3F4F6"} />
      </mesh>
      {isFront && (
        <mesh position={[0, 0.56, 0.01]}>
          <planeGeometry args={[2.26, 0.24]} />
          <meshBasicMaterial color="#0047FF" />
        </mesh>
      )}
      <lineSegments geometry={edges}>
        <lineBasicMaterial
          color={isDragActive || isFront ? "#0047FF" : "#CBD5E1"}
        />
      </lineSegments>
    </group>
  );
}

function IngestionScene({
  isDragActive,
  ingestionCount,
  slideCount,
}: UploadIngestionCanvasProps) {
  const burstClock = useRef(10);
  const frameRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (ingestionCount > 0) {
      burstClock.current = 0;
    }
  }, [ingestionCount]);

  useFrame((_, delta) => {
    if (burstClock.current < 10) {
      burstClock.current += delta;
    }
    if (frameRef.current) {
      const targetScale = isDragActive ? 1.08 : 1.0;
      const next = THREE.MathUtils.damp(
        frameRef.current.scale.x,
        targetScale,
        8,
        delta
      );
      frameRef.current.scale.setScalar(next);
    }
  });

  const clampedSheets = Math.min(Math.max(slideCount, 3), 8);

  return (
    <group ref={frameRef}>
      <gridHelper
        args={[8, 8, isDragActive ? "#0047FF" : "#D1D5DB", "#F1F5F9"]}
        position={[0, -1.05, 0]}
      />
      {Array.from({ length: clampedSheets }).map((_, idx) => (
        <IngestSheet
          key={idx}
          index={idx}
          total={clampedSheets}
          isDragActive={isDragActive}
          burstClock={burstClock}
        />
      ))}
    </group>
  );
}

export function UploadIngestionCanvas(props: UploadIngestionCanvasProps) {
  return (
    <div className="relative h-44 w-full overflow-hidden rounded-md border border-rule bg-paper-subtle">
      <Canvas
        orthographic
        dpr={[1, 2]}
        camera={{ position: [0, 0.2, 6], zoom: 68, near: 0.1, far: 30 }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={["#F8F9FB"]} />
        <IngestionScene {...props} />
      </Canvas>
      <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-2 rounded-sm border border-rule bg-white px-2.5 py-1 font-sans text-xs font-medium text-ink">
        <span className="inline-block h-2 w-2 rounded-full bg-cobalt" />
        <span>
          {props.slideCount} slides · {props.sourceFormat}
        </span>
      </div>
    </div>
  );
}
