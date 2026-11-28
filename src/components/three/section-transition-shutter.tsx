"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface SectionTransitionShutterProps {
  triggerKey: number;
  label?: string;
}

const BLADE_COUNT = 7;

function LouverBlades({
  activeClock,
  onComplete,
}: {
  activeClock: React.MutableRefObject<number>;
  onComplete: () => void;
}) {
  const groupRefs = useRef<(THREE.Mesh | null)[]>([]);
  const completedRef = useRef(false);
  const geo = useMemo(() => new THREE.PlaneGeometry(2.4, 12), []);

  useFrame((_, delta) => {
    activeClock.current += delta;
    const t = activeClock.current;
    const duration = 0.56;

    for (let i = 0; i < BLADE_COUNT; i++) {
      const mesh = groupRefs.current[i];
      if (!mesh) continue;
      const delay = i * 0.028;
      const local = Math.max(0, Math.min(1, (t - delay) / (duration - 0.16)));

      // Architectural shutter flip: sweeps from closed plane to 90deg open razor edge
      const angle = local * (Math.PI / 2);
      mesh.rotation.y = angle;
      mesh.scale.x = Math.max(0.001, Math.cos(angle));
    }

    if (t >= duration && !completedRef.current) {
      completedRef.current = true;
      onComplete();
    }
  });

  return (
    <group>
      {Array.from({ length: BLADE_COUNT }).map((_, i) => {
        const x = (i - (BLADE_COUNT - 1) / 2) * 2.38;
        const isAccent = i === BLADE_COUNT - 1;
        return (
          <mesh
            key={i}
            ref={(el) => {
              groupRefs.current[i] = el;
            }}
            geometry={geo}
            position={[x, 0, 0]}
          >
            <meshBasicMaterial
              color={isAccent ? "#0047FF" : "#0A0A0A"}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </group>
  );
}

export function SectionTransitionShutter({
  triggerKey,
  label,
}: SectionTransitionShutterProps) {
  const [visible, setVisible] = useState(false);
  const activeClock = useRef(0);

  useEffect(() => {
    if (triggerKey === 0) return;
    activeClock.current = 0;
    setVisible(true);
  }, [triggerKey]);

  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[90]">
      <Canvas
        orthographic
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 5], zoom: 90, near: 0.1, far: 20 }}
        gl={{ alpha: true, antialias: true }}
      >
        <LouverBlades
          activeClock={activeClock}
          onComplete={() => setVisible(false)}
        />
      </Canvas>
      {label && (
        <div className="absolute bottom-6 left-6 border border-white bg-ink px-4 py-2 font-mono text-xs uppercase tracking-widest text-white">
          STAGE SWITCH // {label}
        </div>
      )}
    </div>
  );
}
