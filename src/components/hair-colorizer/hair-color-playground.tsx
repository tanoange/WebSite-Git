"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createStylizedLongWavyHairstyleModel } from "./hairModel";

const presets = [["Biondo miele","#d4a254"],["Castano","#593b2d"],["Rame","#bd5432"],["Rosa","#d77c9b"],["Viola","#8152b4"],["Blu","#367db8"]];
const light = (c:string) => new THREE.Color(c).lerp(new THREE.Color("#fff8ea"),.24);
const shade = (c:string) => new THREE.Color(c).lerp(new THREE.Color("#211b24"),.38);
function curve(points:[number,number,number][],radius:number,material:THREE.Material){
 const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
 return new THREE.Mesh(new THREE.TubeGeometry(path,48,radius,8,false),material);
}
function HairModel({color}:{color:string}){
 const host=useRef<HTMLDivElement>(null), mats=useRef<THREE.MeshPhysicalMaterial[]>([]), colorRef=useRef(color);
 useEffect(()=>{colorRef.current=color;const [b,h,s]=mats.current;if(b)b.color.set(color);if(h)h.color.copy(light(color));if(s)s.color.copy(shade(color));},[color]);
 useEffect(()=>{
  const el=host.current;if(!el)return;
  const scene=new THREE.Scene();scene.background=new THREE.Color("#eee7df");
  const camera=new THREE.PerspectiveCamera(40,1,.1,100);camera.position.set(0,.1,5.5);
  const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;el.appendChild(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xfff4e8,0x5a433a,2.1));
  const key=new THREE.DirectionalLight(0xfff0db,3.2);key.position.set(-3,4,5);scene.add(key);
  const rim=new THREE.DirectionalLight(0xf4c7a2,1.7);rim.position.set(3,1.5,-3);scene.add(rim);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,.16,0);controls.minDistance=4.2;controls.maxDistance=8.5;controls.minPolarAngle=Math.PI*.27;controls.maxPolarAngle=Math.PI*.73;
  const hair=createStylizedLongWavyHairstyleModel({qualityPriority:"balanced",textureSize:512});hair.scale.setScalar(.9);hair.position.y=.08;scene.add(hair);
  const base=new THREE.MeshPhysicalMaterial({color:colorRef.current,roughness:.5,sheen:.7,sheenRoughness:.42});
  const high=new THREE.MeshPhysicalMaterial({color:light(colorRef.current),roughness:.32,sheen:.8,sheenRoughness:.3});
  const dark=new THREE.MeshPhysicalMaterial({color:shade(colorRef.current),roughness:.62,sheen:.4});mats.current=[base,high,dark];
  Array.from({length:13},(_,i)=>-.66+i*.11).forEach((x,i)=>{
   const side=Math.sign(x||1),z=.36+(i%2)*.035;
   const pts:[number,number,number][]=[[x*.45,1.42,z-.06],[x*.76,1.08,z],[x,.62,z+.04],[x+side*.08,.14,z+.08],[x-side*.09,-.34,z+.1],[x+side*.12,-.82,z+.09],[x-side*.08,-1.25,z+.05]];
   const lock=curve(pts,i%3===0?.052:.043,i%3===0?high:base);lock.castShadow=true;hair.add(lock);
   if(i%2===0)hair.add(curve(pts.map(([a,b,c])=>[a-.014,b,c+.035]),.006,high));
  });
  const waves:[number,number,number][][]=[[[-.44,-.44,.48],[-.67,-.7,.5],[-.43,-.96,.52],[-.16,-.87,.5],[.02,-1.2,.48]],[[.34,-.44,.5],[.59,-.68,.52],[.43,-.96,.54],[.14,-1.06,.51],[.22,-1.28,.49]]];
  waves.forEach(p=>hair.add(curve(p,.052,base)));
  hair.traverse(n=>{if(!(n instanceof THREE.Mesh))return;n.castShadow=true;n.receiveShadow=true;const part=n.userData.sculptComponent as {primitive?:string}|undefined;if(part?.primitive==="tube")n.scale.multiplyScalar(.74);const old=Array.isArray(n.material)?n.material[0]:n.material;const id=(old.userData.sculptMaterial as {id?:string}|undefined)?.id;if(id)n.material=id==="highlight"?high:id==="shadow"?dark:base;});
  const resize=()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);};
  const observer=new ResizeObserver(resize);observer.observe(el);resize();let frame=0;
  const draw=()=>{controls.update();renderer.render(scene,camera);frame=requestAnimationFrame(draw);};draw();
  return ()=>{cancelAnimationFrame(frame);observer.disconnect();controls.dispose();scene.traverse(n=>{if(n instanceof THREE.Mesh){n.geometry.dispose();const ms=Array.isArray(n.material)?n.material:[n.material];ms.forEach(m=>m.dispose());}});renderer.dispose();renderer.domElement.remove();mats.current=[];};
 },[]);
 return <div className="hair-model-canvas" ref={host}/>;
}
export default function HairColorPlayground(){
 const [color,setColor]=useState("#b9854c");
 return <section className="hair-playground section-pad" id="prova-colore">
  <div className="section-kicker"><span>04</span><p className="eyebrow">Il tuo prossimo look</p></div>
  <div className="section-heading hair-playground-heading"><div><h2>Prova il tuo<br/><em>colore.</em></h2><p>Scegli una tinta e confronta la foto con il modello 3D.</p></div><span className="demo-tag">ANTEPRIMA<br/>DIMOSTRATIVA</span></div>
  <div className="hair-color-controls">
   <label className="hair-color-picker" htmlFor="hair-color-input"><span className="color-picker-swatch" style={{backgroundColor:color}}/><span><strong>Scegli qualsiasi colore</strong><small>Seleziona liberamente una tinta dal pannello colore.</small></span><input id="hair-color-input" type="color" value={color} onChange={e=>setColor(e.target.value)} aria-describedby="hair-color-value"/></label>
   <span id="hair-color-value" className="hair-color-value" aria-live="polite">{color.toUpperCase()}</span>
   <div className="hair-color-presets" role="group" aria-label="Colori suggeriti">{presets.map(([label,value])=><button key={value} type="button" className="hair-preset" onClick={()=>setColor(value)} aria-label={"Prova "+label} style={{backgroundColor:value}}/>)}</div>
  </div>
  <div className="hair-preview-grid">
   <article className="hair-preview-card"><div className="hair-preview-label"><span>01</span><strong>Foto di riferimento</strong><small>Colore dimostrativo</small></div><div className="hair-photo-frame">
    <Image src="/capelli-demo.jpg" alt="Capelli lunghi e mossi biondi, fotografati da dietro in salone" width={1080} height={1350} priority/>
    <svg className="hair-tint-overlay" viewBox="0 0 1080 1350" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="hair-shape" transform="translate(540 70) scale(.85 .94) translate(-540 -70)"><path d="M346 76 C260 94 207 158 190 263 C172 373 211 473 167 572 C138 638 75 698 65 775 C53 850 113 883 91 951 C65 1037 101 1123 171 1177 C222 1216 250 1269 321 1302 C365 1322 414 1281 463 1274 C522 1265 573 1315 628 1308 C691 1300 744 1250 791 1207 C839 1163 824 1094 850 1034 C879 970 839 923 840 871 C840 817 874 774 847 716 C816 649 760 590 754 515 C746 419 769 312 728 216 C693 132 612 82 527 73 C461 65 399 65 346 76 Z"/></clipPath></defs><g clipPath="url(#hair-shape)" style={{mixBlendMode:"color"}}><rect width="1080" height="1350" fill={color} fillOpacity=".42"/></g></svg>
   </div></article>
   <article className="hair-preview-card"><div className="hair-preview-label"><span>02</span><strong>Modello 3D</strong><small>Trascina per ruotare · rotella per zoom</small></div><HairModel color={color}/></article>
  </div>
  <p className="hair-color-disclaimer">Simulazione indicativa basata su una sola foto. Non prevede il risultato di una tinta reale, che dipende dal colore di partenza e dai capelli: chiedi una consulenza in salone.</p>
 </section>;
}
