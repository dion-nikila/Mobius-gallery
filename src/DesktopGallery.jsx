import { memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Line, useCursor } from "@react-three/drei";
import * as THREE from "three";

function mod(n, m) {
  return ((n % m) + m) % m;
}

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function expFollow(speed, delta) {
  return 1 - Math.exp(-speed * Math.min(delta, 0.033));
}

const TAU = Math.PI * 2;

const STRIP_RADIUS = 2.66;
const STRIP_HALF_WIDTH = 0.6;
const PANEL_DENSITY_BASE = 16;
const PANEL_ASPECT = 0.52 / 0.94;
const IDLE_LOOP_SPEED = 0.022;

function mobiusPoint(u, v, radius = STRIP_RADIUS) {
  const half = u / 2;
  const r = radius + v * Math.cos(half);

  return new THREE.Vector3(
    r * Math.cos(u),
    v * Math.sin(half),
    r * Math.sin(u)
  );
}

function mobiusFrame(u, v = 0, radius = STRIP_RADIUS) {
  const eps = 0.001;
  const p = mobiusPoint(u, v, radius);
  const pu1 = mobiusPoint(u + eps, v, radius);
  const pu0 = mobiusPoint(u - eps, v, radius);
  const pv1 = mobiusPoint(u, v + eps, radius);
  const pv0 = mobiusPoint(u, v - eps, radius);

  const tangent = pu1.sub(pu0).normalize();
  const across = pv1.sub(pv0).normalize();
  const normal = new THREE.Vector3().crossVectors(across, tangent).normalize();

  return { position: p, tangent, across, normal };
}

function createMobiusGeometry(
  radius = STRIP_RADIUS,
  halfWidth = STRIP_HALF_WIDTH,
  radialSegments = 420,
  widthSegments = 30
) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= radialSegments; i++) {
    const u = (i / radialSegments) * TAU;

    for (let j = 0; j <= widthSegments; j++) {
      const v = (j / widthSegments - 0.5) * halfWidth * 2;
      const p = mobiusPoint(u, v, radius);
      positions.push(p.x, p.y, p.z);
      uvs.push(i / radialSegments, j / widthSegments);
    }
  }

  const row = widthSegments + 1;

  for (let i = 0; i < radialSegments; i++) {
    for (let j = 0; j < widthSegments; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + j + 1;
      const d = i * row + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

function createLoopPoints(v, count = 480) {
  const points = [];

  for (let i = 0; i <= count; i++) {
    const u = (i / count) * TAU;
    const p = mobiusPoint(u, v, STRIP_RADIUS);
    points.push([p.x, p.y, p.z]);
  }

  return points;
}

function createRibs() {
  return Array.from({ length: 52 }, (_, i) => {
    const u = (i / 52) * TAU;

    return Array.from({ length: 18 }, (_, j) => {
      const v = THREE.MathUtils.lerp(-STRIP_HALF_WIDTH, STRIP_HALF_WIDTH, j / 17);
      const p = mobiusPoint(u, v, STRIP_RADIUS);
      return [p.x, p.y, p.z];
    });
  });
}

function useArtworkTexture(image) {
  const loadedTexture = useLoader(THREE.TextureLoader, image);
  const texture = useMemo(() => {
    const nextTexture = loadedTexture.clone();
    const imageAspect =
      loadedTexture.image?.width && loadedTexture.image?.height
        ? loadedTexture.image.width / loadedTexture.image.height
        : PANEL_ASPECT;

    if (imageAspect > PANEL_ASPECT) {
      nextTexture.repeat.set(PANEL_ASPECT / imageAspect, 1);
      nextTexture.offset.set((1 - nextTexture.repeat.x) / 2, 0);
    } else {
      nextTexture.repeat.set(1, imageAspect / PANEL_ASPECT);
      nextTexture.offset.set(0, (1 - nextTexture.repeat.y) / 2);
    }

    nextTexture.colorSpace = THREE.SRGBColorSpace;
    nextTexture.anisotropy = 4;
    nextTexture.wrapS = THREE.ClampToEdgeWrapping;
    nextTexture.wrapT = THREE.ClampToEdgeWrapping;
    nextTexture.needsUpdate = true;

    return nextTexture;
  }, [loadedTexture]);

  useEffect(() => () => texture.dispose(), [texture]);

  return texture;
}

function MobiusBand({ mobile }) {
  const geometry = useMemo(() => mobile
    ? createMobiusGeometry(STRIP_RADIUS, STRIP_HALF_WIDTH, 176, 8)
    : createMobiusGeometry(), [mobile]);
  const topEdge = useMemo(() => createLoopPoints(STRIP_HALF_WIDTH), []);
  const bottomEdge = useMemo(() => createLoopPoints(-STRIP_HALF_WIDTH), []);
  const centerLine = useMemo(() => createLoopPoints(0), []);
  const blueGuide = useMemo(() => createLoopPoints(-STRIP_HALF_WIDTH * 0.48), []);
  const paleGuide = useMemo(() => createLoopPoints(STRIP_HALF_WIDTH * 0.48), []);
  const ribs = useMemo(() => createRibs(), []);

  return (
    <group>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#081321"
          roughness={0.34}
          metalness={0.38}
          clearcoat={0.9}
          clearcoatRoughness={0.16}
          transparent
          opacity={0.74}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh geometry={geometry} scale={[1.012, 1.012, 1.012]}>
        <meshBasicMaterial
          color="#6fd6ff"
          transparent
          opacity={0.11}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>

      <Line points={topEdge} color="#42baff" lineWidth={5} transparent opacity={0.115} depthWrite={false} />
      <Line points={bottomEdge} color="#42baff" lineWidth={4} transparent opacity={0.09} depthWrite={false} />
      <Line points={topEdge} color="#f4fcff" lineWidth={1.82} transparent opacity={1} />
      <Line points={bottomEdge} color="#74ceff" lineWidth={1.38} transparent opacity={0.86} />
      <Line points={centerLine} color="#e4f8ff" lineWidth={0.92} transparent opacity={0.62} />
      <Line points={blueGuide} color="#83bdff" lineWidth={0.76} transparent opacity={0.46} />
      <Line points={paleGuide} color="#c6efff" lineWidth={0.74} transparent opacity={0.4} />

      {ribs.map((rib, i) => (
        <Line
          key={i}
          points={rib}
          color="#dff3ff"
          lineWidth={0.56}
          transparent
          opacity={i % 4 === 0 ? 0.32 : 0.1}
        />
      ))}
    </group>
  );
}

function TwistAccent({ motionRef }) {
  const tracer = useRef(null);
  const halo = useRef(null);

  const accentPath = useMemo(
    () => createLoopPoints(STRIP_HALF_WIDTH * 0.82),
    []
  );

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.033);
    const intro = smoothstep(0.3, 2.2, state.clock.elapsedTime);

    const u = mod(
      motionRef.current.progress * 1.02 + state.clock.elapsedTime * 0.11,
      TAU
    );

    const frame = mobiusFrame(u, STRIP_HALF_WIDTH * 0.82, STRIP_RADIUS);
    const target = frame.position
      .clone()
      .add(frame.normal.clone().multiplyScalar(0.04));

    if (tracer.current) {
      tracer.current.position.lerp(target, 1 - Math.exp(-8 * safeDelta));
      tracer.current.material.opacity = THREE.MathUtils.damp(
        tracer.current.material.opacity,
        0.95 * intro,
        5,
        safeDelta
      );
    }

    if (halo.current) {
      halo.current.position.lerp(target, 1 - Math.exp(-6 * safeDelta));
      halo.current.scale.setScalar(
        THREE.MathUtils.damp(
          halo.current.scale.x || 0,
          1 + Math.sin(state.clock.elapsedTime * 2.4) * 0.08,
          5,
          safeDelta
        )
      );
      halo.current.material.opacity = THREE.MathUtils.damp(
        halo.current.material.opacity,
        0.18 * intro,
        4,
        safeDelta
      );
    }
  });

  return (
    <group>
      <Line
        points={accentPath}
        color="#9adfff"
        lineWidth={1.08}
        transparent
        opacity={0.2}
      />

      <mesh ref={halo}>
        <sphereGeometry args={[0.07, 18, 18]} />
        <meshBasicMaterial
          color="#7fd8ff"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <mesh ref={tracer}>
        <sphereGeometry args={[0.022, 16, 16]} />
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function FlowBeads() {
  const beads = useRef([]);
  const beadData = useMemo(
    () => [
      { v: STRIP_HALF_WIDTH, offset: 0.0, size: 0.036, color: "#e9fbff", speed: 1.0 },
      { v: STRIP_HALF_WIDTH, offset: 2.1, size: 0.026, color: "#8fd6ff", speed: 0.9 },
      { v: -STRIP_HALF_WIDTH, offset: 0.85, size: 0.032, color: "#7fd0ff", speed: 1.0 },
      { v: -STRIP_HALF_WIDTH, offset: 3.15, size: 0.022, color: "#d4f3ff", speed: 0.85 },
      { v: 0, offset: 4.1, size: 0.018, color: "#ffffff", speed: 0.75 },
      { v: STRIP_HALF_WIDTH * 0.45, offset: 7.6, size: 0.026, color: "#d4f3ff", speed: 0.88 },
      { v: STRIP_HALF_WIDTH * -0.72, offset: 10.2, size: 0.022, color: "#8fd6ff", speed: 0.95 },
    ],
    []
  );

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.033);

    beadData.forEach((bead, i) => {
      const mesh = beads.current[i];
      if (!mesh) return;

      const u = mod(
        bead.offset + state.clock.elapsedTime * 0.34 * bead.speed,
        bead.v === 0 ? TAU : 2 * TAU
      );
      // Off-center lanes switch sides after one turn and close after two.
      const point = mobiusPoint(u, bead.v);
      const intro = smoothstep(0.25, 2.3, state.clock.elapsedTime);
      const pulse = (0.8 + Math.sin(state.clock.elapsedTime * 2.2 + i) * 0.2) * intro;

      mesh.position.copy(point);
      mesh.scale.setScalar(THREE.MathUtils.damp(mesh.scale.x || 0, pulse, 8, safeDelta));
      mesh.material.opacity = THREE.MathUtils.damp(mesh.material.opacity, 0.86 * intro, 5, safeDelta);
    });
  });

  return (
    <group>
      {beadData.map((bead, i) => (
        <mesh key={i} ref={(el) => (beads.current[i] = el)}>
          <sphereGeometry args={[bead.size, 16, 16]} />
          <meshBasicMaterial color={bead.color} transparent opacity={0} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function FloatingPoetry() {
  const outerRing = useRef(null);
  const ring = useRef(null);
  const innerRing = useRef(null);

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.033);
    const intro = smoothstep(0.45, 2.6, state.clock.elapsedTime);

    if (outerRing.current) {
      outerRing.current.rotation.z += safeDelta * 0.016;
      outerRing.current.material.opacity = THREE.MathUtils.damp(
        outerRing.current.material.opacity,
        0.05 * intro,
        3,
        safeDelta
      );
    }

    if (ring.current) {
      ring.current.rotation.z += safeDelta * 0.035;
      ring.current.material.opacity = THREE.MathUtils.damp(
        ring.current.material.opacity,
        0.14 * intro,
        3,
        safeDelta
      );
    }

    if (innerRing.current) {
      innerRing.current.rotation.z -= safeDelta * 0.025;
      innerRing.current.material.opacity = THREE.MathUtils.damp(
        innerRing.current.material.opacity,
        0.07 * intro,
        3,
        safeDelta
      );
    }
  });

  return (
    <group>
      <mesh ref={outerRing} position={[0, -0.055, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[3.02, 0.0024, 8, 260]} />
        <meshBasicMaterial
          color="#67ccff"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <mesh ref={ring} position={[0, -0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.28, 0.0038, 8, 220]} />
        <meshBasicMaterial
          color="#cbeeff"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <mesh ref={innerRing} position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.72, 0.0026, 8, 180]} />
        <meshBasicMaterial
          color="#8ed8ff"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function ArtworkPanel({ mobile, index, count, art, motionRef, onSelect }) {
  const frame = useRef(null);
  const panel = useRef(null);
  const ghost = useRef(null);
  const glow = useRef(null);
  const inlay = useRef(null);
  const [hovered, setHovered] = useState(false);

  useCursor(hovered);

  const texture = useArtworkTexture(art.panel);
  const printAxes = useRef({
    cameraUp: new THREE.Vector3(), up: new THREE.Vector3(), normal: new THREE.Vector3(),
    eye: new THREE.Vector3(), inverted: false,
  });

  useFrame((state, delta) => {
    if (!frame.current || !panel.current || !ghost.current) return;

    const safeDelta = Math.min(delta, 0.033);
    const motion = motionRef.current;

    const base = ((index + 0.5) / count) * TAU;
    const u = mod(base + motion.progress, TAU);
    const mobius = mobiusFrame(u, 0, STRIP_RADIUS);

    const localCamera = state.camera.position.clone();
    frame.current.parent?.worldToLocal(localCamera);

    const cameraDir = localCamera.clone().sub(mobius.position).normalize();

    let yAxis = mobius.across.clone().normalize();
    let zAxis = mobius.normal.clone().normalize();

    const dotToCamera = zAxis.dot(cameraDir);

    if (frame.current.userData.side == null) {
      frame.current.userData.side = dotToCamera >= 0 ? 1 : -1;
    }

    if (frame.current.userData.side === 1 && dotToCamera < -0.22) {
      frame.current.userData.side = -1;
    } else if (frame.current.userData.side === -1 && dotToCamera > 0.22) {
      frame.current.userData.side = 1;
    }

    if (frame.current.userData.side === -1) {
      yAxis.multiplyScalar(-1);
      zAxis.multiplyScalar(-1);
    }

    const radialDirection = mobius.position.clone();
    radialDirection.y = 0;
    radialDirection.normalize();

    const cameraRadial = localCamera.clone();
    cameraRadial.y = 0;
    cameraRadial.normalize();

    const facingArc = (radialDirection.dot(cameraRadial) + 1) / 2;
    const focus = smoothstep(0.12, 0.92, facingArc);
    const backness = 1 - focus;

    const cameraUp = new THREE.Vector3(0, 1, 0);
    const uprightStrength = smoothstep(0.5, 0.95, focus);

    if (uprightStrength > 0.001) {
      const readableUp = yAxis.clone().lerp(cameraUp, uprightStrength * 0.88).normalize();
      yAxis.copy(readableUp);
    }

    // Relax foreshortening on the near arc only. The far edge still
    // follows the full twist of the ribbon.
    const near = mobile ? smoothstep(.12, .9, focus) : 0;
    // Use the unsaturated arc so each print opens and closes progressively
    // even where the brightness and size have already reached their peak.
    const front = mobile ? smoothstep(.68, 1, facingArc) * (1 - (motion.fold ?? 0)) : 0;
    const rest = motion.rest;
    const emphasis = rest?.index === index ? rest.weight : 0;
    const pose = frame.current.userData;
    pose.open = THREE.MathUtils.damp(pose.open ?? 0, emphasis, 11, safeDelta);
    const open = pose.open * front;
    const faceAssist = focus * .08 + near * .30 + front * .37 + open * .22;
    zAxis.lerp(cameraDir, faceAssist).normalize();

    yAxis.sub(zAxis.clone().multiplyScalar(yAxis.dot(zAxis))).normalize();
    if (yAxis.lengthSq() < 0.001) yAxis.set(0, 1, 0);

    let xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
    yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();

    if (focus > 0.55 && yAxis.dot(cameraUp) < 0) {
      xAxis.multiplyScalar(-1);
      yAxis.multiplyScalar(-1);
    }

    if (near > 0) {
      const screenUp = printAxes.current.cameraUp.setFromMatrixColumn(state.camera.matrixWorld, 1)
        .applyQuaternion(frame.current.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
      if (screenUp.dot(yAxis) < 0) screenUp.negate();
      yAxis.lerp(screenUp, near * .4 + front * .36 + open * .23);
      xAxis.crossVectors(yAxis, zAxis).normalize();
      yAxis.crossVectors(zAxis, xAxis).normalize();
    }

    const lift = (hovered ? 0.12 : 0.045 + focus * 0.04) + front * .075 + open * .085;
    const cardCenter = mobius.position.clone().add(zAxis.clone().multiplyScalar(lift));
    const targetQuaternion = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis)
    );

    // Project an ellipse in camera space, then bring each print back into
    // the moving strip's local coordinates so navigation can reverse mid-flight.
    const fold = motion.fold || 0;
    const phase = state.clock.elapsedTime * .32;
    const swell = Math.sin(phase + base * 2);
    const angle = base + (motion.spin ?? 0) + (motion.drift ?? 0) + .036 * Math.sin(phase * .63) + .018 * swell;
    if (fold > .0001) {
      const depth = 7.6 + 1.15 * Math.cos(angle + .55);
      const height = 2 * depth * Math.tan(THREE.MathUtils.degToRad(state.camera.fov / 2));
      const aspect = state.size.width / state.size.height;
      const orbit = new THREE.Vector3(
        height * aspect * (.39 * Math.sin(angle) + .038 * Math.cos(angle)),
        height * (.335 * Math.cos(angle) - .055 * Math.sin(angle) - .05), -depth
      );
      const parent = frame.current.parent;
      cardCenter.lerp(parent.worldToLocal(state.camera.localToWorld(orbit)), fold);
      const rotation = parent.getWorldQuaternion(new THREE.Quaternion()).invert()
        .multiply(state.camera.quaternion)
        .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(
          -.44 + .54 * Math.sin(angle) + .14 * swell, .26 * Math.sin(angle * 2 + phase),
          -Math.atan2(Math.sin(angle) / aspect, Math.cos(angle)) - .09, "ZXY"
        )));
      targetQuaternion.slerp(rotation, fold);
    }
    // Bend each print away from the centre like a page lifting off a table.
    const geometry = panel.current.geometry;
    const vertices = geometry.attributes.position;
    if (fold > .0001 || geometry.userData.bent) {
      for (let i = 0; i < vertices.count; i++) {
        const y = geometry.attributes.uv.getY(i);
        vertices.setZ(i, fold * ((.36 + .1 * swell) * (y - .5) ** 2 - .045));
      }
      vertices.needsUpdate = true;
      geometry.userData.bent = fold > .0001;
    }
    const follow = motion.held ? 1 : expFollow(Math.abs(motion.velocity) > .1 ? 22 : 8, safeDelta);
    if (!frame.current.userData.ready) {
      frame.current.position.copy(cardCenter);
      frame.current.quaternion.copy(targetQuaternion);
      frame.current.userData.ready = true;
    } else {
      frame.current.position.lerp(cardCenter, follow);
      frame.current.quaternion.slerp(targetQuaternion, follow);
    }

    // Preserve the twisted paper and the shadow behind it. Only change the
    // UV transform when the visible side or the top of the print changes.
    const axes = printAxes.current;
    frame.current.updateWorldMatrix(true, false);
    const world = frame.current.matrixWorld;
    axes.eye.setFromMatrixPosition(world).sub(state.camera.position);
    axes.normal.setFromMatrixColumn(world, 2);
    axes.up.setFromMatrixColumn(world, 1).normalize();
    axes.cameraUp.setFromMatrixColumn(state.camera.matrixWorld, 1);
    const vertical = axes.up.dot(axes.cameraUp);
    if (Math.abs(vertical) > .12) axes.inverted = vertical < 0;
    const back = axes.normal.dot(axes.eye) > 0;
    const flipX = back !== axes.inverted;
    // Change the crop with the near edge to preserve the aspect ratio.
    const widen = 1 + .12 * near * (1 - fold) + .11 * open;
    const crop = PANEL_ASPECT * widen * texture.image.height / texture.image.width;
    const rx = Math.min(1, crop);
    const ry = Math.min(1, 1 / crop);
    texture.repeat.set(flipX ? -rx : rx, axes.inverted ? -ry : ry);
    texture.offset.set((1 - texture.repeat.x) / 2, (1 - texture.repeat.y) / 2);

    const intro = smoothstep(0.05, 2.1, state.clock.elapsedTime);
    const densityScale = Math.min(1, Math.sqrt(PANEL_DENSITY_BASE / count));
    const homeScale =
      (hovered ? 1.28 : 0.76 + focus * 0.5) * (0.82 + intro * 0.18) * densityScale;
    // Taper only foreground prints near the ends of the diagonal, where
    // the newly opened corners would otherwise reach the title or header.
    const edge = mobile && near > 0
      ? smoothstep(.39, .66, Math.abs(axes.eye.dot(axes.cameraUp) / axes.eye.length()) / Math.tan(THREE.MathUtils.degToRad(state.camera.fov / 2)))
      : 0;
    const targetScale = THREE.MathUtils.lerp(homeScale * (1 + near * (.04 - .13 * edge)), Math.min(2.26, 1.86 * state.size.width / state.size.height) * (1 - .11 * Math.cos(angle)), fold);
    const targetOpacity = THREE.MathUtils.lerp((hovered ? 1 : 0.52 + focus * 0.48) * intro, .92, fold);
    const ghostOpacity = (hovered ? 0.08 : 0.025 + backness * 0.18) * intro * (1 - fold);
    const ghostScale = 0.92 + backness * 0.08;

    panel.current.scale.x = THREE.MathUtils.damp(panel.current.scale.x, targetScale * widen, 6.4, safeDelta);
    panel.current.scale.y = THREE.MathUtils.damp(panel.current.scale.y, targetScale, 6.4, safeDelta);

    panel.current.material.opacity = THREE.MathUtils.damp(
      panel.current.material.opacity,
      targetOpacity,
      6,
      safeDelta
    );

    // Skip the three backing planes completely once the prints unfold.
    ghost.current.visible = glow.current.visible = inlay.current.visible = fold < .99;
    ghost.current.material.opacity = THREE.MathUtils.damp(
      ghost.current.material.opacity,
      ghostOpacity,
      5,
      safeDelta
    );
    ghost.current.scale.x = THREE.MathUtils.damp(ghost.current.scale.x, ghostScale, 5, safeDelta);
    ghost.current.scale.y = THREE.MathUtils.damp(ghost.current.scale.y, ghostScale, 5, safeDelta);

    if (glow.current) {
      glow.current.material.opacity = THREE.MathUtils.damp(
        glow.current.material.opacity,
        (hovered ? 0.25 : 0.06 + focus * 0.16) * (1 - fold),
        5,
        safeDelta
      );
    }

    if (inlay.current) {
      inlay.current.material.opacity = THREE.MathUtils.damp(
        inlay.current.material.opacity,
        (hovered ? 0.8 : 0.5 + focus * 0.24) * (1 - fold),
        5,
        safeDelta
      );
    }
  });

  return (
    <group ref={frame}>
      <mesh ref={glow} position={[0, 0, -0.012]}>
        <planeGeometry args={[0.74, 1.24]} />
        <meshBasicMaterial
          color="#9bc7ff"
          transparent
          opacity={0.06}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>

      <mesh ref={inlay} position={[0, 0, -0.007]}>
        <planeGeometry args={[0.62, 1.06]} />
        <meshBasicMaterial
          color="#010309"
          transparent
          opacity={0.52}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh ref={ghost} position={[0, 0, -0.016]} renderOrder={2}>
        <planeGeometry args={[0.54, 0.94, 1, 1]} />
        <meshBasicMaterial
          map={texture}
          transparent
          opacity={0.12}
          depthWrite={false}
          depthTest={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      <mesh
        ref={panel}
        position={[0, 0, 0.004]}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
        onClick={(e) => {
          e.stopPropagation();
          if (motionRef.current.moved || e.delta >= 8) return;
          onSelect(art);
        }}
      >
        <planeGeometry args={[0.52, 0.94, 1, 20]} />
        <meshBasicMaterial
          map={texture}
          transparent
          opacity={0.98}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

const MemoizedArtworkPanel = memo(ArtworkPanel);

// Fit both edges of the twisted strip inside a perspective frustum. A
// nearer edge consumes more screen space, so centering its origin alone
// would cut off the lower turn. Only recompute for a new viewport.
function fitPhone(width, height) {
  const available = Math.max(height * .45, height - 72 - Math.max(138, width * .34));
  const portrait = 1 - smoothstep(.52, 1.4, width / available);
  const pitch = -.5 + portrait * .23;
  const roll = .07 + portrait * 1.15;
  const cameraTilt = Math.atan2(1.2, 7.6);
  const distance = Math.hypot(1.2, 7.6);
  const focal = height / (2 * Math.tan(THREE.MathUtils.degToRad(39 / 2)));
  const points = [];
  for (const yaw of [-.285, -.195]) {
    const rotation = new THREE.Euler(pitch, yaw, roll, "ZXY");
    for (let i = 0; i < 96; i++) {
      for (const side of [-1, 1]) {
        points.push(mobiusPoint(i * TAU / 96, side * .65)
          .applyEuler(rotation).applyAxisAngle(new THREE.Vector3(1,0,0), cameraTilt));
      }
    }
  }
  const mid = Math.min(40, height * .055);
  let low = 0, high = 1.2;
  let x = 0, y = 0;
  for (let step = 0; step < 13; step++) {
    const scale = (low + high) / 2;
    let left = -Infinity, right = Infinity, bottom = -Infinity, top = Infinity;
    for (const point of points) {
      const unit = (distance - point.z * scale) / focal;
      left = Math.max(left, -width * .51 * unit - point.x * scale);
      right = Math.min(right, width * .51 * unit - point.x * scale);
      bottom = Math.max(bottom, (mid - available * .492) * unit - point.y * scale);
      top = Math.min(top, (mid + available * .492) * unit - point.y * scale);
    }
    if (left <= right && bottom <= top) {
      low = scale;
      x = (left + right) / 2;
      y = (bottom + top) / 2;
    } else high = scale;
  }
  return { scale: low, x, y: y * Math.cos(cameraTilt), z: -y * Math.sin(cameraTilt), pitch, roll };
}

// Coast to the nearest print at the predicted stopping point. Blend in
// only the small alignment correction so the initial release speed survives.
function settlePrint(motion, group, camera, count, dt) {
  const rest = motion.rest;
  const friction = 3.15;
  if (rest.index === undefined) {
    const eye = group.worldToLocal(camera.position.clone());
    const front = Math.atan2(eye.z, eye.x);
    const step = TAU / count;
    const stop = motion.progress + motion.velocity / friction;
    const slot = Math.round((front - stop) / step - .5);
    rest.index = mod(slot, count);
    rest.correction = front - (slot + .5) * step - stop;
  }
  const before = rest.elapsed;
  const now = rest.elapsed += dt;
  const decay = Math.exp(-friction * dt);
  const coast = motion.velocity * (1 - decay) / friction;
  motion.velocity *= decay;
  const align = smoothstep(.12, .92, now) - smoothstep(.12, .92, before);
  const resume = smoothstep(2.35, 3.65, now);
  rest.weight = smoothstep(.22, .94, now) * (1 - resume);
  motion.progress = mod(motion.progress + coast + rest.correction * align + IDLE_LOOP_SPEED * resume * dt, TAU);
  if (now >= 3.65) motion.rest = null;
}

function Scene({ mobile, isVisible, spin, turn, artworks, motionRef, onSelect, onProgress }) {
  const group = useRef(null);
  const ribbon = useRef(null);
  const invalidate = useThree(state => state.invalidate);
  const size = useThree(state => state.size);
  const fit = useMemo(() => mobile ? fitPhone(size.width, size.height) : null, [mobile, size.width, size.height]);
  const remaining = useRef(0);
  useEffect(() => {
    remaining.current = 3;
    invalidate();
  }, [invalidate, spin, turn, size]);
  // Navigation uses display-rate frames. Once settled, sample the
  // slower paper motion at film cadence, and stop when the tab is hidden.
  useEffect(() => {
    if (!turn || !isVisible) return;
    const timer = window.setInterval(() => {
      if (remaining.current <= 0) invalidate();
    }, 1000 / 24);
    return () => window.clearInterval(timer);
  }, [turn, isVisible, invalidate]);
  const previousProgressIndex = useRef(-1);

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.033);
    const motion = motionRef.current;

    remaining.current -= safeDelta;
    if (turn && remaining.current > 0) state.invalidate();
    motion.fold = THREE.MathUtils.damp(motion.fold ?? 0, turn ? 1 : 0, 4.2, safeDelta);
    // Keep orbit travel independent of the selected artwork and user drag.
    if (turn && !motion.scrub) {
      motion.drift = mod((motion.drift ?? 0) + IDLE_LOOP_SPEED * 1.6 * Math.min(delta, .065), TAU);
    }
    motion.spin = THREE.MathUtils.damp(motion.spin ?? 0, spin + (motion.scrub || 0), motion.scrub ? 19 : 5, safeDelta);
    ribbon.current.scale.setScalar(Math.max(.001, 1 - motion.fold ** 1.4));
    ribbon.current.visible = motion.fold < .98;
    if (turn || !mobile) motion.rest = null;
    const dt = Math.min(delta, .065);
    if (motion.rest && group.current) {
      settlePrint(motion, group.current, state.camera, artworks.length, Math.min(delta, .25));
    } else if (!motion.held) {
      const friction = mobile ? 3.15 : 5;
      const decay = Math.exp(-friction * dt);
      const travel = motion.velocity * (1 - decay) / friction;
      motion.progress = mod(motion.progress + IDLE_LOOP_SPEED * dt + travel, TAU);
      motion.velocity *= decay;
    }

    const progressIndex = mod(Math.round((-motion.progress / TAU) * artworks.length), artworks.length);
    if ((!turn || previousProgressIndex.current < 0) && progressIndex !== previousProgressIndex.current) {
      previousProgressIndex.current = progressIndex;
      onProgress(progressIndex);
    }

    if (group.current) {
      const intro = smoothstep(0.05, 2.2, state.clock.elapsedTime);
      const aspect = state.size.width / state.size.height;
      const homeScale = mobile ? fit.scale * 1.025 : .85 + intro * .12 * THREE.MathUtils.smoothstep(aspect, 1, 1.55);
      const targetScale = THREE.MathUtils.lerp(homeScale, .82, motion.fold);
      const nextScale = THREE.MathUtils.damp(group.current.scale.x, targetScale, mobile ? 10 : 3.2, safeDelta);
      group.current.scale.setScalar(nextScale);
      group.current.position.x = THREE.MathUtils.damp(group.current.position.x, fit?.x ?? 0, 7, safeDelta);
      group.current.position.z = THREE.MathUtils.damp(group.current.position.z, fit?.z ?? 0, 7, safeDelta);
      group.current.position.y = THREE.MathUtils.damp(
        group.current.position.y,
        (fit?.y ?? .06) + (1 - intro) * .18,
        3.2,
        safeDelta
      );

      group.current.rotation.order = mobile ? "ZXY" : "XYZ";
      group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, fit?.pitch ?? -.5, mobile ? 6 : 2, safeDelta);
      group.current.rotation.y = THREE.MathUtils.damp(
        group.current.rotation.y,
        -0.24 + Math.sin(state.clock.elapsedTime * 0.12) * 0.045,
        2,
        safeDelta
      );
      group.current.rotation.z = THREE.MathUtils.damp(group.current.rotation.z, fit?.roll ?? .07, mobile ? 6 : 2, safeDelta);
    }
  }, -1);

  return (
    <>
      <color attach="background" args={["#02040a"]} />
      <fog attach="fog" args={["#02040a", 5.9, 12.4]} />

      <ambientLight intensity={1.08} />
      <directionalLight position={[3.2, 4.7, 4.2]} intensity={2.75} castShadow />
      <pointLight position={[-3.2, -0.6, -2.5]} intensity={4.8} color="#79c9ff" />
      <pointLight position={[3.0, 1.2, 2.8]} intensity={3.8} color="#5fbfff" />
      <pointLight position={[0, 2.2, 4.5]} intensity={2.35} color="#ffffff" />

      <group ref={group} position={[0, 0.24, 0]} scale={[0.82, 0.82, 0.82]}>
        <group ref={ribbon}>
        <MobiusBand mobile={mobile} />
        <FloatingPoetry />
        <TwistAccent motionRef={motionRef} />
        <FlowBeads />
        </group>

        {artworks.map((art, i) => (
          <Suspense key={art.id} fallback={null}>
          <MemoizedArtworkPanel
            mobile={mobile}
            index={i}
            count={artworks.length}
            art={art}
            motionRef={motionRef}
            onSelect={onSelect}
          />
          </Suspense>
        ))}
      </group>

    </>
  );
}

const MemoizedScene = memo(Scene);

function ContextGuard({ onFailure }) {
  const canvas = useThree((state) => state.gl.domElement);

  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onFailure);
    return () => canvas.removeEventListener("webglcontextlost", onFailure);
  }, [canvas, onFailure]);

  return null;
}

export default function MobiusGallery({ mobile, spin, turn, artworks, isVisible, motionRef, onSelect, onProgress, onFailure }) {
  return (
    <Canvas
      fallback={null}
      camera={{ position: [0, 1.2, 7.6], fov: 39 }}
      dpr={mobile ? [1, 1.25] : [1, 1.5]}
      frameloop={!isVisible ? "never" : turn ? "demand" : "always"}
      shadows={!mobile}
      gl={{ antialias: true, alpha: false }}
    >
      <ContextGuard onFailure={onFailure} />
      <Suspense fallback={null}>
        <MemoizedScene mobile={mobile} isVisible={isVisible} spin={spin} turn={turn} artworks={artworks} motionRef={motionRef} onSelect={onSelect} onProgress={onProgress} />
      </Suspense>
    </Canvas>
  );
}
