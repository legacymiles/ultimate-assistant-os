"use client";

// ---------------------------------------------------------------------------
// Message Friends — a pretend phone messenger for every shelf of the arcade.
//
// A child sends messages to four drawn, fictional friends (Bear, Bunny, Robot,
// Dino). It is entirely make-believe and offline: no contacts, no network, no
// sharing, and no <input> or <textarea> anywhere — the game draws its own
// keyboard on the canvas, so the phone's real keyboard can never open and a
// child can never type into anything real.
//
// It is one canvas (through GameCanvas) rather than a DOM chat list, for the
// same reason every other game is: bubbles fly, bounce and wobble at 60 fps on
// a cheap tablet without React re-rendering, there is no text to select and
// nothing on the page that scrolls. The chat keeps only the last few bubbles;
// older ones drift up and fade out at the top.
//
// The same messenger branches hard on age:
//
//   Babies    six giant letter buttons. Every tap flies a big letter bubble
//             into the chat, says the letter, and a friend answers at once
//             with a bouncing sticker and a giggle. Nothing can be wrong.
//   Toddlers  pick a friend, then send picture-word cards (CAT, DOG, LOVE
//             YOU...) and big letters ("C" gets "C is for CAT!"). The friend
//             answers with the matching sound and sticker. From level 4 the
//             friend asks for a card; from 7 by its word only. Every five
//             messages is a small cheer.
//   Kids      a real QWERTY keyboard — the layout they will meet on every
//             phone and laptop — with Space, Delete, Send and a page key that
//             flips to a whole page of emoji they can send (the friend answers
//             each one with its own noise). One free-chat
//             turn (the friend answers by keyword, never echoing what was
//             typed), then spelling challenges: the friend sends a picture and
//             a word to type over a faint ghost; from level 5 every other word
//             is built from jumbled letter tiles. A wrong letter wobbles its
//             key with a soft sound and is simply not entered.
//
// Layout rule: nothing touchable sits in the four 110 px corners or above
// y = 112 (the arcade's lock and home bubble). In portrait the bottom band
// between the corners holds one wide key (Space, or the toddler's friends
// key); in landscape the chat moves left and the keyboard right.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { CANDY, Particles, TAU, clamp, easeOutBack, glow, heart, hsl, lerp, rand, spring, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import {
  FREE_CHAT_WAIT,
  FRIENDS,
  PICTURE_WORDS,
  STRUGGLE_WRONG,
  acceptLetter,
  babyLetters,
  babyRotateEvery,
  babySticker,
  cardsFor,
  celebrateLine,
  challengeLine,
  ghostLetters,
  letterReply,
  lettersForCards,
  makeChallenges,
  milestoneDue,
  normalizeTyped,
  replyFor,
  rotateCard,
  starsFor,
  toddlerAsk,
  toddlerReply,
  type Ask,
  type Challenge,
  type Friend,
  type PicId,
  type PictureWord,
  type Reply,
  type SoundKind,
} from "@/lib/baby-no-scroll/games/messages";

// ===========================================================================
// Drawing kit. Pictures and faces are drawn in a 100-unit box centred on 0,0.
// ===========================================================================

type Fill = string | CanvasGradient;

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

function rrFill(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: Fill): void {
  rr(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}

function circ(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: Fill): void {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function ell(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot: number, fill: Fill): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
  g.fill();
}

function tri(g: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, fill: Fill): void {
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.lineTo(cx, cy);
  g.closePath();
  g.fill();
}

/** A radial body gradient lit from the top-left: the house "toy you could pick up" look. */
function radial(g: CanvasRenderingContext2D, x: number, y: number, r: number, light: string, dark: string): CanvasGradient {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r * 1.05);
  gr.addColorStop(0, light);
  gr.addColorStop(1, dark);
  return gr;
}

function lin(g: CanvasRenderingContext2D, y0: number, y1: number, top: string, bottom: string): CanvasGradient {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bottom);
  return gr;
}

function shine(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = -0.5): void {
  ell(g, x, y, rx, ry, rot, "rgba(255,255,255,0.6)");
}

function eyes(g: CanvasRenderingContext2D, x1: number, x2: number, y: number, r: number, open = 1): void {
  for (const x of [x1, x2]) {
    g.save();
    g.translate(x, y);
    g.scale(1, Math.max(0.1, open));
    circ(g, 0, 0, r, "#1d1530");
    circ(g, -r * 0.3, -r * 0.35, r * 0.38, "#ffffff");
    g.restore();
  }
}

function smile(g: CanvasRenderingContext2D, x: number, y: number, rw: number, lw: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.lineCap = "round";
  g.beginPath();
  g.arc(x, y - rw * 0.4, rw, 0.2 * Math.PI, 0.8 * Math.PI);
  g.stroke();
}

function cheeks(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  circ(g, -x, y, r, "rgba(255,110,150,0.42)");
  circ(g, x, y, r, "rgba(255,110,150,0.42)");
}

function puffs(g: CanvasRenderingContext2D, list: readonly (readonly [number, number, number])[], fill: Fill): void {
  g.fillStyle = fill;
  g.beginPath();
  for (const [x, y, r] of list) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fill();
}

/** Every picture in the game: cards, stickers, challenge pictures. */
function drawPic(g: CanvasRenderingContext2D, id: PicId, x: number, y: number, s: number, t: number): void {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.lineCap = "round";
  g.lineJoin = "round";
  switch (id) {
    case "cat": {
      tri(g, -34, -12, -30, -46, -6, -28, "#e8772a");
      tri(g, 34, -12, 30, -46, 6, -28, "#e8772a");
      tri(g, -28, -20, -27, -38, -14, -28, "#ffa3b5");
      tri(g, 28, -20, 27, -38, 14, -28, "#ffa3b5");
      circ(g, 0, 4, 36, radial(g, 0, 4, 36, "#ffd08f", "#e2701f"));
      ell(g, 0, 15, 16, 11, 0, "#fff0dc");
      eyes(g, -13, 13, -2, 5.5);
      tri(g, -5, 8, 5, 8, 0, 13, "#ff6f91");
      g.strokeStyle = "#7a3b12";
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(-4.5, 13, 4.5, 0, Math.PI);
      g.stroke();
      g.beginPath();
      g.arc(4.5, 13, 4.5, 0, Math.PI);
      g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 1.8;
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.moveTo(sx * 16, 11);
        g.lineTo(sx * 42, 5);
        g.moveTo(sx * 16, 16);
        g.lineTo(sx * 42, 18);
        g.stroke();
      }
      cheeks(g, 22, 10, 5);
      shine(g, -14, -18, 9, 5);
      break;
    }
    case "dog": {
      ell(g, -30, 2, 11, 24, 0.35, "#7a4a24");
      ell(g, 30, 2, 11, 24, -0.35, "#7a4a24");
      circ(g, 0, 0, 32, radial(g, 0, 0, 32, "#f3cd9a", "#c4834a"));
      ell(g, 14, -15, 10, 8, 0.3, "#a86a35");
      ell(g, 0, 24, 6, 8, 0, "#ff7b93");
      ell(g, 0, 13, 18, 12, 0, "#fff1dc");
      eyes(g, -12, 12, -6, 5);
      ell(g, 0, 5, 7.5, 5.5, 0, "#3a2414");
      circ(g, -2, 3.5, 1.8, "rgba(255,255,255,0.8)");
      g.strokeStyle = "#5a3418";
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(0, 10);
      g.lineTo(0, 15);
      g.arc(-5, 15, 5, 0, Math.PI * 0.9);
      g.moveTo(0, 15);
      g.arc(5, 15, 5, Math.PI, Math.PI * 0.1, true);
      g.stroke();
      shine(g, -12, -18, 8, 5);
      break;
    }
    case "sun": {
      for (let i = 0; i < 12; i++) {
        g.save();
        g.rotate((i / 12) * TAU + t * 0.4);
        tri(g, -6, -33, 6, -33, 0, -49, i % 2 ? "#ffb12b" : "#ffd23a");
        g.restore();
      }
      circ(g, 0, 0, 31, radial(g, 0, 0, 31, "#fff6a8", "#ffae00"));
      eyes(g, -10, 10, -5, 4);
      smile(g, 0, 8, 10, 3, "#a65a00");
      cheeks(g, 18, 6, 4.5);
      break;
    }
    case "car": {
      rrFill(g, -26, -30, 50, 28, 12, "#e83a3a");
      rrFill(g, -20, -25, 18, 18, 5, "#c8efff");
      rrFill(g, 2, -25, 17, 18, 5, "#c8efff");
      rrFill(g, -46, -8, 92, 30, 12, lin(g, -8, 22, "#ff7465", "#c41f2a"));
      circ(g, 41, 2, 4.5, "#fff6a8");
      circ(g, -42, 4, 3.5, "#ffb3a0");
      for (const wx of [-26, 26]) {
        circ(g, wx, 23, 12, "#2b2b3a");
        circ(g, wx, 23, 5, "#c9cbd8");
      }
      ell(g, -14, -2, 18, 3, 0, "rgba(255,255,255,0.5)");
      break;
    }
    case "ball": {
      g.save();
      g.beginPath();
      g.arc(0, 0, 38, 0, TAU);
      g.clip();
      g.fillStyle = "#ff4d5e";
      g.fillRect(-50, -50, 100, 100);
      ell(g, 0, 0, 27, 42, 0, "#ffffff");
      ell(g, 0, 0, 17, 42, 0, "#3aa0ff");
      ell(g, 0, 0, 7, 42, 0, "#ffd23a");
      const sh = g.createRadialGradient(-12, -14, 4, 0, 0, 42);
      sh.addColorStop(0, "rgba(255,255,255,0.35)");
      sh.addColorStop(1, "rgba(0,0,60,0.32)");
      g.fillStyle = sh;
      g.fillRect(-50, -50, 100, 100);
      g.restore();
      shine(g, -15, -19, 10, 6);
      break;
    }
    case "mom": {
      ell(g, 0, 8, 36, 40, 0, "#6b3a1f");
      circ(g, 0, -2, 26, radial(g, 0, -2, 26, "#ffe3cc", "#f0b18c"));
      ell(g, 0, -19, 27, 12, 0, "#6b3a1f");
      ell(g, -16, -12, 10, 7, 0.6, "#6b3a1f");
      tri(g, 22, -30, 9, -41, 9, -19, "#ff5fa2");
      tri(g, 22, -30, 35, -41, 35, -19, "#ff5fa2");
      circ(g, 22, -30, 4.5, "#ff2f86");
      eyes(g, -9, 9, -1, 3.6);
      smile(g, 0, 9, 8, 2.6, "#b23a4a");
      cheeks(g, 16, 6, 4.5);
      break;
    }
    case "dad": {
      circ(g, -28, 4, 6, "#f0b18c");
      circ(g, 28, 4, 6, "#f0b18c");
      circ(g, 0, 2, 28, radial(g, 0, 2, 28, "#ffe3cc", "#f0b18c"));
      g.fillStyle = "#4a2e1a";
      g.beginPath();
      g.ellipse(0, -12, 29, 17, 0, Math.PI, TAU);
      g.fill();
      eyes(g, -10, 10, 0, 3.4);
      g.strokeStyle = "#2b2b3a";
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(-10, 0, 8, 0, TAU);
      g.moveTo(18, 0);
      g.arc(10, 0, 8, 0, TAU);
      g.moveTo(-2, 0);
      g.lineTo(2, 0);
      g.stroke();
      ell(g, -6, 13, 8, 3.8, 0.2, "#4a2e1a");
      ell(g, 6, 13, 8, 3.8, -0.2, "#4a2e1a");
      smile(g, 0, 21, 6, 2.4, "#b23a4a");
      break;
    }
    case "hand": {
      g.save();
      g.translate(0, 34);
      g.rotate(Math.sin(t * 6) * 0.25);
      g.translate(0, -34);
      const skin = "#ffcfa8";
      rrFill(g, -21, -38, 10, 40, 5, skin);
      rrFill(g, -9, -46, 10, 46, 5, skin);
      rrFill(g, 3, -44, 10, 44, 5, skin);
      rrFill(g, 15, -34, 10, 36, 5, skin);
      g.save();
      g.translate(-22, 10);
      g.rotate(-0.8);
      rrFill(g, -5, -22, 10, 26, 5, skin);
      g.restore();
      rrFill(g, -22, -10, 47, 42, 16, radial(g, 0, 10, 26, "#ffe3cc", "#f2b086"));
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 3;
      g.beginPath();
      g.arc(4, 0, 44, -1.25, -0.8);
      g.stroke();
      g.beginPath();
      g.arc(4, 0, 44, -2.35, -1.9);
      g.stroke();
      g.restore();
      break;
    }
    case "heart": {
      const k = 1 + Math.sin(t * 5) * 0.05;
      g.scale(k, k);
      heart(g, 0, 4, 86);
      g.fillStyle = radial(g, -6, -4, 44, "#ff9bb2", "#d9113d");
      g.fill();
      shine(g, -18, -12, 9, 6, -0.6);
      break;
    }
    case "fish": {
      tri(g, 24, 0, 46, -20, 46, 20, "#ff7a1a");
      tri(g, -10, -17, 8, -30, 14, -14, "#ff9a3a");
      ell(g, -4, 0, 32, 22, 0, radial(g, -4, 0, 32, "#ffd88a", "#ff7a1a"));
      ell(g, 6, 0, 4, 18, 0, "rgba(255,255,255,0.85)");
      circ(g, -20, -5, 6.5, "#ffffff");
      circ(g, -21, -5, 3.8, "#1d1530");
      g.strokeStyle = "#a04400";
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(-30, 4, 4, 0.1, Math.PI * 0.8);
      g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(-40, -22, 4, 0, TAU);
      g.moveTo(-43, -34);
      g.arc(-46, -34, 3, 0, TAU);
      g.stroke();
      break;
    }
    case "star": {
      star(g, 0, 4, 47, 21, 5);
      g.fillStyle = radial(g, 0, 4, 46, "#fff6a0", "#ffb300");
      g.fill();
      g.strokeStyle = "#f09000";
      g.lineWidth = 2;
      g.stroke();
      eyes(g, -9, 9, 2, 3.8);
      smile(g, 0, 13, 7, 2.6, "#a65a00");
      shine(g, -13, -10, 6, 4);
      break;
    }
    case "moon": {
      g.save();
      g.beginPath();
      g.arc(-2, 0, 38, 0, TAU);
      g.clip();
      g.beginPath();
      g.rect(-50, -50, 100, 100);
      g.moveTo(52, -12);
      g.arc(20, -12, 32, 0, TAU);
      g.fillStyle = radial(g, -14, 4, 36, "#fffbd6", "#f2c94a");
      g.fill("evenodd");
      g.restore();
      g.strokeStyle = "#a57a10";
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(-22, 0, 5, 0.1, Math.PI - 0.1);
      g.stroke();
      smile(g, -16, 18, 6, 2.4, "#a57a10");
      circ(g, -28, 12, 4, "rgba(255,120,150,0.45)");
      g.fillStyle = "#ffffff";
      star(g, 30, 26, 7, 3, 5);
      g.fill();
      star(g, 38, 6, 4, 1.8, 5);
      g.fill();
      break;
    }
    case "duck": {
      g.fillStyle = "rgba(90,180,255,0.75)";
      g.beginPath();
      g.moveTo(-48, 34);
      for (let i = 0; i <= 8; i++) g.quadraticCurveTo(-48 + i * 12 + 6, 28, -48 + (i + 1) * 12, 34);
      g.lineTo(50, 46);
      g.lineTo(-48, 46);
      g.fill();
      ell(g, 6, 14, 34, 21, 0, radial(g, 6, 14, 34, "#fff6a0", "#ffc000"));
      circ(g, -14, -14, 19, radial(g, -14, -14, 19, "#fff6a0", "#ffc000"));
      ell(g, 14, 9, 16, 9, -0.35, "#ffaf00");
      ell(g, -33, -9, 11, 5.5, 0.05, "#ff8a1a");
      eyes(g, -18, -18, -19, 4);
      circ(g, -24, -8, 3.5, "rgba(255,120,150,0.45)");
      shine(g, -20, -24, 6, 3.5);
      break;
    }
    case "cake": {
      ell(g, 0, 34, 44, 8, 0, "#e6e6f5");
      rrFill(g, -36, 0, 72, 32, 8, lin(g, 0, 32, "#ffa6c9", "#ec5f98"));
      rrFill(g, -38, -10, 76, 16, 8, "#fff4f9");
      for (const dx of [-26, -10, 6, 22]) circ(g, dx, 6, 5, "#fff4f9");
      const spr = ["#3aa0ff", "#ffd23a", "#47d16c", "#9a5cff"];
      for (let i = 0; i < 6; i++) rrFill(g, -28 + i * 11, 14 + (i % 2) * 8, 6, 3, 1.5, spr[i % 4]);
      rrFill(g, -3, -34, 6, 24, 2, "#6fc3ff");
      ell(g, 0, -40, 5, 7.5 + Math.sin(t * 12), 0, "#ffae00");
      ell(g, 0, -39, 2.5, 4, 0, "#fff6a8");
      break;
    }
    case "bus": {
      rrFill(g, -48, -26, 96, 50, 12, lin(g, -26, 24, "#ffde5a", "#f0a400"));
      for (let i = 0; i < 4; i++) rrFill(g, -40 + i * 18, -18, 14, 15, 4, "#c8efff");
      rrFill(g, 30, -18, 11, 30, 3, "#9fd8f2");
      g.fillStyle = "#e07b00";
      g.fillRect(-48, 4, 76, 4);
      for (const wx of [-26, 26]) {
        circ(g, wx, 25, 11, "#2b2b3a");
        circ(g, wx, 25, 4.5, "#c9cbd8");
      }
      circ(g, 44, 12, 3.5, "#ffffff");
      ell(g, -16, -22, 26, 2.5, 0, "rgba(255,255,255,0.55)");
      break;
    }
    case "tree": {
      rrFill(g, -7, 6, 14, 40, 4, "#8a5a2b");
      const leaf = radial(g, 0, -10, 40, "#8ef07a", "#23963a");
      puffs(g, [[-19, -2, 20], [19, -2, 20], [0, -20, 27]], leaf);
      circ(g, -14, -8, 4.5, "#ff3b3b");
      circ(g, 13, -20, 4.5, "#ff3b3b");
      circ(g, 6, 4, 4.5, "#ff3b3b");
      shine(g, -8, -32, 8, 4);
      break;
    }
    case "boat": {
      g.translate(0, Math.sin(t * 2) * 2);
      rrFill(g, -2, -42, 4, 50, 2, "#7a4a24");
      tri(g, 3, -40, 3, 4, 34, 4, "#ffffff");
      tri(g, -3, -30, -3, 4, -26, 4, "#ffe08a");
      tri(g, 2, -42, 2, -34, 12, -38, "#ff4d6d");
      g.fillStyle = lin(g, 8, 30, "#ff6b5b", "#c4202c");
      g.beginPath();
      g.moveTo(-42, 8);
      g.lineTo(42, 8);
      g.lineTo(30, 30);
      g.lineTo(-30, 30);
      g.closePath();
      g.fill();
      g.fillStyle = "#4fb3ff";
      g.beginPath();
      g.moveTo(-50, 34);
      for (let i = 0; i < 5; i++) g.quadraticCurveTo(-50 + i * 20 + 10, 26, -50 + (i + 1) * 20, 34);
      g.lineTo(50, 50);
      g.lineTo(-50, 50);
      g.fill();
      break;
    }
    case "frog": {
      const skin = radial(g, 0, 0, 44, "#9ef586", "#2aa83a");
      circ(g, -20, -16, 13, skin);
      circ(g, 20, -16, 13, skin);
      ell(g, 0, 6, 42, 28, 0, skin);
      circ(g, -20, -18, 8.5, "#ffffff");
      circ(g, 20, -18, 8.5, "#ffffff");
      eyes(g, -19, 21, -17, 4.6);
      g.strokeStyle = "#14601f";
      g.lineWidth = 3.4;
      g.beginPath();
      g.arc(0, 2, 24, 0.18 * Math.PI, 0.82 * Math.PI);
      g.stroke();
      cheeks(g, 28, 12, 5);
      shine(g, -14, -4, 8, 4);
      break;
    }
    case "kite": {
      g.rotate(Math.sin(t * 1.5) * 0.08);
      g.strokeStyle = "#4a4a6a";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, 30);
      g.bezierCurveTo(14, 38, -10, 44, 8, 50);
      g.stroke();
      tri(g, 4, 37, 12, 33, 12, 41, "#ff4d6d");
      tri(g, 0, 44, -8, 40, -8, 48, "#3aa0ff");
      tri(g, 0, -44, 28, -8, 0, -8, "#ff4d6d");
      tri(g, 0, -44, -28, -8, 0, -8, "#ffd23a");
      tri(g, -28, -8, 0, 30, 0, -8, "#3aa0ff");
      tri(g, 28, -8, 0, 30, 0, -8, "#47d16c");
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, -44);
      g.lineTo(0, 30);
      g.moveTo(-28, -8);
      g.lineTo(28, -8);
      g.stroke();
      break;
    }
    case "egg": {
      ell(g, 0, 4, 29, 37, 0, radial(g, 0, 4, 37, "#fffef8", "#ecd3a4"));
      circ(g, -9, -8, 4.5, "#f7c6da");
      circ(g, 11, 10, 5.5, "#bfe4ff");
      circ(g, -6, 22, 3.5, "#c9f2c0");
      circ(g, 12, -16, 3, "#ffe08a");
      shine(g, -11, -18, 7, 10, -0.3);
      break;
    }
    case "hat": {
      tri(g, -28, 34, 28, 34, 0, -38, lin(g, -38, 34, "#d27bff", "#7a2cff"));
      circ(g, -8, 12, 4, "#ffd23a");
      circ(g, 8, -6, 4, "#4fe3c1");
      circ(g, -2, -20, 3, "#ff6f91");
      circ(g, 12, 22, 4, "#ff6f91");
      circ(g, -16, 28, 3, "#4fe3c1");
      ell(g, 0, 34, 32, 6, 0, "#5b1fd1");
      circ(g, 0, -40, 8, radial(g, 0, -40, 8, "#fff6a0", "#ffb300"));
      break;
    }
    case "cup": {
      g.strokeStyle = "rgba(255,255,255,0.8)";
      g.lineWidth = 3;
      for (const sx of [-8, 6]) {
        g.beginPath();
        g.moveTo(sx, -24);
        g.bezierCurveTo(sx - 6, -30, sx + 6, -36, sx, -44);
        g.stroke();
      }
      g.strokeStyle = "#2f7be0";
      g.lineWidth = 7;
      g.beginPath();
      g.arc(22, 6, 12, -Math.PI / 2, Math.PI / 2);
      g.stroke();
      rrFill(g, -26, -18, 46, 48, 10, lin(g, -18, 30, "#7fc0ff", "#2f7be0"));
      heart(g, -3, 6, 18);
      g.fillStyle = "#ffffff";
      g.fill();
      ell(g, -16, -6, 4, 12, 0, "rgba(255,255,255,0.45)");
      break;
    }
    case "pig": {
      tri(g, -28, -12, -30, -40, -8, -28, "#ff8fb0");
      tri(g, 28, -12, 30, -40, 8, -28, "#ff8fb0");
      circ(g, 0, 4, 34, radial(g, 0, 4, 34, "#ffd6e1", "#ff8fb0"));
      ell(g, 0, 13, 14, 10, 0, "#ff7aa0");
      ell(g, -5, 13, 2.6, 4, 0, "#c4406a");
      ell(g, 5, 13, 2.6, 4, 0, "#c4406a");
      eyes(g, -13, 13, -6, 4.2);
      cheeks(g, 22, 8, 5);
      shine(g, -14, -14, 8, 5);
      break;
    }
    case "cow": {
      tri(g, -20, -26, -30, -44, -12, -30, "#f5e6c8");
      tri(g, 20, -26, 30, -44, 12, -30, "#f5e6c8");
      ell(g, -36, -10, 12, 6, -0.3, "#f2f2f6");
      ell(g, 36, -10, 12, 6, 0.3, "#f2f2f6");
      ell(g, 0, 0, 30, 35, 0, radial(g, 0, 0, 34, "#ffffff", "#d8d8e4"));
      ell(g, -14, -17, 10, 8, 0.4, "#2b2b2b");
      ell(g, 18, -4, 8, 10, -0.3, "#2b2b2b");
      ell(g, 0, 21, 22, 13, 0, "#ffb3c6");
      ell(g, -8, 21, 3, 4.5, 0, "#c45a7a");
      ell(g, 8, 21, 3, 4.5, 0, "#c45a7a");
      eyes(g, -12, 12, -4, 4);
      break;
    }
    case "bed": {
      rrFill(g, -44, 22, 6, 14, 2, "#8a5a2b");
      rrFill(g, 38, 22, 6, 14, 2, "#8a5a2b");
      rrFill(g, -46, -26, 12, 54, 5, "#b0703a");
      rrFill(g, -40, 6, 86, 18, 6, "#ffffff");
      rrFill(g, -16, 0, 62, 24, 8, lin(g, 0, 24, "#8cc4ff", "#4a7be0"));
      for (let i = 0; i < 4; i++) circ(g, -6 + i * 14, 12, 2.5, "rgba(255,255,255,0.7)");
      ell(g, -26, 0, 13, 8, 0, "#fff6e0");
      g.fillStyle = "#ffe066";
      star(g, 20, -24, 7, 3, 5);
      g.fill();
      star(g, -2, -34, 5, 2, 5);
      g.fill();
      break;
    }
    case "bee": {
      ell(g, -6, -24, 12, 16, -0.4, "rgba(225,242,255,0.9)");
      ell(g, 10, -24, 12, 16, 0.4, "rgba(225,242,255,0.9)");
      tri(g, 34, -1, 47, 4, 34, 9, "#2b2210");
      g.save();
      g.beginPath();
      g.ellipse(4, 4, 32, 22, 0, 0, TAU);
      g.clip();
      g.fillStyle = radial(g, 4, 4, 32, "#fff19a", "#ffbf00");
      g.fillRect(-40, -30, 80, 60);
      g.fillStyle = "#2b2210";
      g.fillRect(-4, -30, 8, 60);
      g.fillRect(14, -30, 8, 60);
      g.restore();
      g.strokeStyle = "#2b2210";
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(-18, -14);
      g.lineTo(-26, -30);
      g.moveTo(-12, -16);
      g.lineTo(-14, -32);
      g.stroke();
      circ(g, -26, -31, 3, "#2b2210");
      circ(g, -14, -33, 3, "#2b2210");
      eyes(g, -17, -17, -1, 4.5);
      smile(g, -18, 10, 5, 2.2, "#5a3a00");
      break;
    }
    case "apple": {
      ell(g, 10, -34, 11, 5, -0.5, "#3bbf4a");
      rrFill(g, -2, -40, 4, 16, 2, "#6b3a1f");
      g.fillStyle = radial(g, 0, 6, 38, "#ff8a7a", "#d0152a");
      g.beginPath();
      g.arc(-12, 6, 26, 0, TAU);
      g.moveTo(38, 6);
      g.arc(12, 6, 26, 0, TAU);
      g.fill();
      shine(g, -18, -6, 7, 11, -0.3);
      break;
    }
    case "cloud": {
      puffs(g, [[-22, 6, 18], [0, -6, 24], [22, 6, 18], [0, 12, 20]], radial(g, -6, -8, 44, "#ffffff", "#cfe5ff"));
      eyes(g, -8, 8, 2, 3.2);
      smile(g, 0, 12, 6, 2.4, "#4a6a9a");
      cheeks(g, 15, 9, 3.5);
      break;
    }
    case "house": {
      rrFill(g, 18, -40, 10, 22, 2, "#b04a3a");
      rrFill(g, -32, -6, 64, 44, 4, lin(g, -6, 38, "#fff6e2", "#f0d6a2"));
      tri(g, -42, -2, 42, -2, 0, -42, lin(g, -42, -2, "#ff7465", "#c9302c"));
      rrFill(g, -8, 14, 16, 24, 5, "#8a5a2b");
      circ(g, 4, 27, 1.8, "#ffd23a");
      rrFill(g, -26, 4, 13, 13, 3, "#a6e0ff");
      rrFill(g, 13, 4, 13, 13, 3, "#a6e0ff");
      break;
    }
    case "train": {
      const puff = (t * 0.6) % 1;
      circ(g, -30 + puff * 10, -40 - puff * 8, 6 + puff * 6, `rgba(230,236,250,${0.8 - puff * 0.6})`);
      circ(g, -22 + puff * 6, -48 - puff * 4, 4 + puff * 4, `rgba(230,236,250,${0.6 - puff * 0.5})`);
      rrFill(g, -36, -30, 12, 18, 3, "#333a4a");
      rrFill(g, -39, -34, 18, 6, 3, "#333a4a");
      rrFill(g, -46, -14, 56, 30, 10, lin(g, -14, 16, "#ff7465", "#c9302c"));
      rrFill(g, 4, -34, 36, 50, 6, lin(g, -34, 16, "#6ab4ff", "#2f6be0"));
      rrFill(g, 12, -26, 20, 16, 4, "#d6f1ff");
      rrFill(g, -48, 14, 92, 8, 3, "#333a4a");
      for (const [wx, wr] of [[-34, 9], [-12, 9], [24, 11]] as const) {
        circ(g, wx, 25, wr, "#2b2b3a");
        circ(g, wx, 25, wr * 0.42, "#c9cbd8");
      }
      circ(g, -45, -2, 4, "#fff6a8");
      break;
    }
    case "balloon": {
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, 30);
      g.bezierCurveTo(8, 38, -6, 42, 4, 50);
      g.stroke();
      tri(g, -5, 31, 5, 31, 0, 24, "#c41f4a");
      ell(g, 0, -6, 28, 34, 0, radial(g, 0, -6, 34, "#ff9db2", "#de1248"));
      shine(g, -11, -20, 7, 11, -0.4);
      break;
    }
    case "rainbow": {
      const cols = ["#ff4d4d", "#ff9a2e", "#ffd93a", "#4fd16a", "#3aa0ff", "#9a5cff"];
      g.lineWidth = 7;
      g.lineCap = "butt";
      cols.forEach((c, i) => {
        g.strokeStyle = c;
        g.beginPath();
        g.arc(0, 22, 42 - i * 6.5, Math.PI, TAU);
        g.stroke();
      });
      const cl = radial(g, 0, 20, 30, "#ffffff", "#dbeaff");
      puffs(g, [[-44, 24, 10], [-34, 20, 12], [-24, 26, 9]], cl);
      puffs(g, [[44, 24, 10], [34, 20, 12], [24, 26, 9]], cl);
      break;
    }
    case "flower": {
      g.strokeStyle = "#3bbf4a";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(0, 6);
      g.lineTo(0, 48);
      g.stroke();
      ell(g, 11, 32, 11, 5, -0.5, "#3bbf4a");
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * 0.3;
        circ(g, Math.cos(a) * 17, -10 + Math.sin(a) * 17, 12.5, i % 2 ? "#ff7ab6" : "#ff9ccb");
      }
      circ(g, 0, -10, 12, radial(g, 0, -10, 12, "#fff6a0", "#ffbf00"));
      eyes(g, -4, 4, -12, 2.2);
      smile(g, 0, -5, 4, 1.8, "#a65a00");
      break;
    }
    default: {
      const never: never = id;
      void never;
    }
  }
  g.restore();
}

/** The four friends' faces. talk 0..1 opens the mouth; open 0..1 is the eyelids. */
function drawFriend(g: CanvasRenderingContext2D, f: Friend, x: number, y: number, r: number, t: number, talk: number, open: number): void {
  g.save();
  g.translate(x, y);
  g.scale(r / 50, r / 50);
  g.lineCap = "round";
  const mouth = (mx: number, my: number, color: string) => {
    if (talk > 0.05) {
      ell(g, mx, my + 2, 6.5, 2 + talk * 6, 0, "#7a1f2a");
      ell(g, mx, my + 3 + talk * 3, 4, 1.5 + talk * 2, 0, "#ff7b93");
    } else smile(g, mx, my, 8, 3, color);
  };
  switch (f.id) {
    case "bear": {
      for (const sx of [-1, 1]) {
        circ(g, sx * 30, -30, 15, "#8a5228");
        circ(g, sx * 30, -30, 8, "#e8b07a");
      }
      circ(g, 0, 2, 40, radial(g, 0, 2, 40, "#d0955a", "#7a4520"));
      ell(g, 0, 17, 20, 15, 0, "#f3d2a6");
      eyes(g, -15, 15, -8, 5.2, open);
      ell(g, 0, 9, 8.5, 6, 0, "#3a2010");
      circ(g, -2.5, 7.5, 2, "rgba(255,255,255,0.8)");
      mouth(0, 21, "#5a2e10");
      cheeks(g, 26, 10, 6);
      shine(g, -16, -22, 10, 5);
      break;
    }
    case "bunny": {
      g.save();
      g.rotate(Math.sin(t * 2.2) * 0.05);
      for (const sx of [-1, 1]) {
        ell(g, sx * 15, -46, 10.5, 28, sx * 0.15, "#fff0f6");
        ell(g, sx * 15, -44, 5, 20, sx * 0.15, "#ffb3d1");
      }
      g.restore();
      circ(g, 0, 6, 38, radial(g, 0, 6, 38, "#ffffff", "#ffc9e0"));
      eyes(g, -14, 14, 0, 5, open);
      tri(g, -4.5, 12, 4.5, 12, 0, 17, "#ff6f9f");
      if (talk <= 0.05) rrFill(g, -4, 21, 8, 7, 2, "#ffffff");
      mouth(0, 22, "#c4406a");
      g.strokeStyle = "rgba(190,120,150,0.7)";
      g.lineWidth = 1.6;
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.moveTo(sx * 10, 16);
        g.lineTo(sx * 32, 12);
        g.moveTo(sx * 10, 19);
        g.lineTo(sx * 32, 21);
        g.stroke();
      }
      cheeks(g, 24, 14, 6);
      shine(g, -16, -14, 9, 5);
      break;
    }
    case "robot": {
      g.strokeStyle = "#8aa0b8";
      g.lineWidth = 3.5;
      g.beginPath();
      g.moveTo(0, -38);
      g.lineTo(0, -52);
      g.stroke();
      const on = Math.sin(t * 4) > 0;
      glow(g, 0, -54, 14, on ? "rgba(255,90,122,0.9)" : "rgba(255,210,58,0.9)", 0.7);
      circ(g, 0, -54, 6, on ? "#ff5a7a" : "#ffd23a");
      circ(g, -42, 0, 6.5, "#8aa0b8");
      circ(g, 42, 0, 6.5, "#8aa0b8");
      rrFill(g, -40, -40, 80, 78, 20, lin(g, -40, 38, "#c8f6ff", "#3aa6d6"));
      rrFill(g, -30, -26, 60, 42, 12, "#13254a");
      const eh = 14 * Math.max(0.15, open);
      rrFill(g, -21, -12 - eh / 2, 13, eh, 5, "#5ff7ff");
      rrFill(g, 8, -12 - eh / 2, 13, eh, 5, "#5ff7ff");
      if (talk > 0.05) {
        for (let i = 0; i < 5; i++) {
          const bh = 2 + talk * 9 * (0.5 + 0.5 * Math.abs(Math.sin(t * 18 + i * 1.3)));
          rrFill(g, -14 + i * 6, 6 - bh / 2, 4, bh, 2, "#5ff7ff");
        }
      } else smile(g, 0, 8, 9, 3, "#5ff7ff");
      rrFill(g, -27, 2, 6, 4, 2, "rgba(255,120,170,0.8)");
      rrFill(g, 21, 2, 6, 4, 2, "rgba(255,120,170,0.8)");
      ell(g, -24, -34, 12, 3, 0, "rgba(255,255,255,0.6)");
      break;
    }
    case "dino": {
      const sp = "#ff9a2e";
      tri(g, -32, -20, -26, -40, -14, -30, sp);
      tri(g, -14, -30, -4, -48, 6, -34, sp);
      tri(g, 6, -34, 18, -46, 24, -28, sp);
      tri(g, 24, -28, 36, -36, 36, -16, sp);
      ell(g, 0, 4, 42, 38, 0, radial(g, 0, 4, 42, "#a6f58a", "#2c9e46"));
      ell(g, 0, 21, 28, 15, 0, "#cdf7b0");
      circ(g, -8, 14, 2.4, "#1f6b2a");
      circ(g, 8, 14, 2.4, "#1f6b2a");
      for (const sx of [-1, 1]) {
        circ(g, sx * 16, -10, 10.5, "#ffffff");
        g.save();
        g.translate(sx * 15, -9);
        g.scale(1, Math.max(0.12, open));
        circ(g, 0, 0, 5.8, "#1d1530");
        circ(g, -1.8, -2, 2, "#ffffff");
        g.restore();
      }
      if (talk > 0.05) {
        ell(g, 0, 26, 9, 2 + talk * 7, 0, "#7a1f2a");
      } else {
        smile(g, 0, 28, 12, 3, "#1f6b2a");
        tri(g, -7, 27, -3, 27, -5, 31, "#ffffff");
        tri(g, 3, 27, 7, 27, 5, 31, "#ffffff");
      }
      cheeks(g, 28, 14, 6);
      shine(g, -18, -18, 10, 5);
      break;
    }
  }
  g.restore();
}

/** A white cartoon glove pointing up at (x, y): the "tap here" hint. */
function drawPointer(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.35);
  g.scale(s / 100, s / 100);
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 10;
  rrFill(g, -9, -4, 18, 46, 9, "#ffffff");
  g.shadowBlur = 0;
  rrFill(g, -22, 28, 48, 40, 18, "#ffffff");
  g.strokeStyle = "#3a2a6a";
  g.lineWidth = 4;
  rr(g, -9, -4, 18, 46, 9);
  g.stroke();
  rr(g, -22, 28, 48, 40, 18);
  g.stroke();
  g.restore();
}

// ===========================================================================
// Sounds — all synthesised, every one soft. The "wrong" sound is a gentle
// downward boop, never a buzzer.
// ===========================================================================

function glide(f0: number, f1: number, dur: number, type: OscillatorType = "sine", gain = 0.22, delay = 0, vib = 0): void {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + delay;
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const env = a.ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(gain, t + 0.02);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (vib > 0) {
    const lfo = a.ctx.createOscillator();
    lfo.frequency.value = 7;
    const depth = a.ctx.createGain();
    depth.gain.value = vib;
    lfo.connect(depth).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  o.connect(env).connect(a.out);
  const send = a.ctx.createGain();
  send.gain.value = 0.18;
  env.connect(send).connect(a.room);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function after(ms: number, fn: () => void): void {
  if (typeof window !== "undefined") window.setTimeout(fn, ms);
}

function playKind(kind: SoundKind): void {
  switch (kind) {
    case "meow":
      glide(600, 950, 0.18, "triangle", 0.2, 0, 14);
      glide(950, 480, 0.4, "triangle", 0.18, 0.17, 20);
      break;
    case "woof":
      glide(330, 150, 0.13, "square", 0.12);
      noise(0.08, 900, 0.22);
      glide(330, 150, 0.13, "square", 0.12, 0.22);
      after(220, () => noise(0.08, 900, 0.22));
      break;
    case "vroom":
      glide(70, 240, 0.7, "sawtooth", 0.1, 0, 6);
      break;
    case "boing":
      glide(180, 640, 0.15, "sine", 0.28);
      glide(640, 260, 0.38, "sine", 0.24, 0.15, 30);
      break;
    case "quack":
      glide(560, 380, 0.12, "square", 0.1);
      glide(560, 380, 0.12, "square", 0.1, 0.18);
      break;
    case "moo":
      glide(160, 118, 0.85, "sawtooth", 0.11, 0, 4);
      break;
    case "oink":
      glide(340, 220, 0.11, "sawtooth", 0.11);
      glide(340, 220, 0.11, "sawtooth", 0.11, 0.16);
      break;
    case "buzz":
      glide(210, 236, 0.7, "sawtooth", 0.07, 0, 30);
      break;
    case "ribbit":
      glide(280, 180, 0.07, "square", 0.13);
      glide(280, 180, 0.09, "square", 0.13, 0.11);
      break;
    case "beep":
      tone(880, { type: "square", duration: 0.1, gain: 0.08 });
      tone(1175, { type: "square", duration: 0.12, gain: 0.08, delay: 0.14 });
      break;
    case "choo":
      noise(0.18, 2600, 0.25, "highpass");
      after(260, () => noise(0.18, 2600, 0.25, "highpass"));
      glide(620, 560, 0.5, "triangle", 0.1, 0.05);
      break;
    case "twinkle":
      [7, 9, 11, 14].forEach((n, i) => note(n, { type: "sine", duration: 0.6, gain: 0.16, delay: i * 0.08, reverb: 0.5 }));
      break;
    case "yum":
      glide(300, 520, 0.16, "sine", 0.24);
      glide(520, 340, 0.22, "sine", 0.22, 0.16);
      break;
    case "giggle":
      for (let i = 0; i < 5; i++) glide(950 - i * 70, 780 - i * 70, 0.08, "sine", 0.18, i * 0.09, 25);
      break;
    case "kiss":
      glide(1300, 2300, 0.07, "sine", 0.22);
      noise(0.03, 6000, 0.08, "highpass");
      tone(660, { type: "sine", duration: 0.5, gain: 0.12, delay: 0.1 });
      break;
    case "blub":
      for (let i = 0; i < 3; i++) glide(280 + i * 120, 700 + i * 160, 0.08, "sine", 0.24, i * 0.12);
      break;
    case "hello":
      note(7, { type: "sine", duration: 0.4, gain: 0.2 });
      note(9, { type: "sine", duration: 0.6, gain: 0.2, delay: 0.12 });
      break;
    case "cheer":
      cheer(5);
      break;
    case "snore":
      glide(130, 95, 0.6, "sawtooth", 0.06);
      glide(420, 820, 0.4, "sine", 0.07, 0.6);
      break;
    case "roar":
      glide(240, 130, 0.5, "sawtooth", 0.1, 0, 18);
      break;
    case "splash":
      noise(0.4, 1800, 0.3, "bandpass");
      glide(500, 900, 0.1, "sine", 0.15, 0.05);
      break;
  }
}

function keyClick(i: number): void {
  note((i % 8) + 5, { type: "sine", duration: 0.25, gain: 0.16, reverb: 0.15 });
  noise(0.02, 4200, 0.06, "highpass");
}

function whoosh(): void {
  noise(0.3, 2300, 0.22, "bandpass");
  glide(260, 1300, 0.26, "sine", 0.07);
}

function ding(): void {
  tone(784, { type: "sine", duration: 0.35, gain: 0.16 });
  tone(1046.5, { type: "sine", duration: 0.5, gain: 0.16, delay: 0.1 });
}

function softNo(): void {
  glide(330, 250, 0.2, "sine", 0.13);
}

// ===========================================================================
// The game.
// ===========================================================================

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type KeyKind = "letter" | "card" | "space" | "del" | "send" | "friends" | "tile" | "pick" | "mode" | "emoji";

interface Key extends Rect {
  kind: KeyKind;
  value: string;
  hue: number;
  pic: PicId | null;
  press: number;
  wobble: number;
  born: number;
  order: number;
  used: boolean;
  /** Index of a build tile in the challenge's tile list. */
  index: number;
}

interface Spec {
  kind: KeyKind;
  value: string;
  hue: number;
  weight: number;
  pic?: PicId;
  index?: number;
}

type Style = "letter" | "sticker" | "typing" | "text";

interface Bubble {
  id: number;
  side: "me" | "friend";
  friend: Friend;
  style: Style;
  text: string;
  pic: PicId | null;
  picScale: number;
  fontScale: number;
  hue: number;
  /** What a tap on the bubble reads out again. */
  speak: string;
  measured: boolean;
  lines: string[];
  w: number;
  h: number;
  ps: number;
  fsz: number;
  y: number;
  vy: number;
  ty: number;
  born: number;
  fromX: number;
  fromY: number;
}

interface Bokeh {
  x: number;
  y: number;
  r: number;
  hue: number;
  speed: number;
  phase: number;
}

const CORNER = 110;
const TOP_SAFE = 112;
// The chat starts below the child's face badge: a bubble that slid under it
// was a message the child could not read.
const CHAT_TOP = TOP_SAFE + 4;
const FONT = "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', 'Arial Rounded MT Bold', system-ui, sans-serif";
const font = (px: number) => `800 ${Math.round(px)}px ${FONT}`;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/**
 * The kids' keyboard is a REAL one (owner, Dec 2026: "make the texting game
 * more cool, a full keyboard"). Three QWERTY rows, exactly where they sit on a
 * phone, so a child who learns to type here can type anywhere. The bottom row
 * carries the page key, the way a phone's does.
 */
const QWERTY: readonly string[] = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

/** The emoji page: the game's own drawn pictures, as keys that send themselves. */
const EMOJI_KEYS: readonly PicId[] = [
  "heart", "star", "rainbow", "sun", "moon", "cloud",
  "cat", "dog", "duck", "frog", "fish", "bee",
  "cake", "apple", "balloon", "flower", "hand", "house",
  "car", "bus", "train", "boat", "pig", "cow",
];

function chunk<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

function createMessages(env: GameEnv, live: { current: ArcadeGameProps }): CanvasGame {
  const age = live.current.age;
  const level = clamp(Math.round(live.current.level) || 1, 1, 10);
  const seed = Math.floor(Math.random() * 100000);
  const motion = env.reduced ? 0.35 : 1;

  let w = 0;
  let h = 0;
  let land = false;
  let gap = 8;
  let fs = 22;
  let clock = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const later = (d: number, fn: () => void) => {
    timers.push({ at: clock + d, fn });
  };
  const parts = new Particles(220);
  let bokeh: Bokeh[] = [];

  let chat: Rect = { x: 0, y: 0, w: 0, h: 0 };
  let panel: Rect = { x: 0, y: 0, w: 0, h: 0 };
  let composer: Rect | null = null;
  let keys: Key[] = [];

  let phase: "pick" | "chat" = age === "baby" ? "chat" : "pick";
  let friend: Friend = FRIENDS[0];
  let picking: Friend | null = null;
  let pickAt = 0;
  const bubbles: Bubble[] = [];
  let nextId = 1;
  const talkUntil: Record<string, number> = {};
  const bounceAt: Record<string, number> = {};
  let lastProgress = 0;

  // babies
  let babyRot = 0;
  let babyTaps = 0;
  let babyFriend = 0;
  let lastMilestone = -999;

  // toddlers
  let cards: PictureWord[] = cardsFor(level, seed);
  let sentCount = 0;
  let turn = 0;
  let ask: Ask | null = null;
  let askSince = 0;
  let askWrong = 0;
  let struggled = false;

  // kids
  type KidStage = "intro" | "free" | "wait" | "challenge" | "done";
  let kidStage: KidStage = "intro";
  /** Which keyboard page is showing: the QWERTY letters, or the emoji. */
  let kidPage: "abc" | "emoji" = "abc";
  const challenges: Challenge[] = makeChallenges(level, seed);
  let ci = 0;
  let typed = "";
  let usedOrder: number[] = [];
  let mistakes = 0;
  let wrongInWord = 0;
  let freeDeadline = 0;
  let typedAt = -9;
  let won = false;

  const current = (): Challenge | null => (kidStage === "challenge" ? challenges[ci] ?? null : null);

  // --- speech ------------------------------------------------------------------

  function voice(text: string, f: Friend = friend): void {
    say(text, { pitch: f.pitch, rate: f.rate });
  }

  // --- bubbles -------------------------------------------------------------------

  function makeBubble(side: "me" | "friend", f: Friend, style: Style, text: string, pic: PicId | null, opts: Partial<Pick<Bubble, "picScale" | "fontScale" | "hue" | "speak">> = {}): Bubble {
    return {
      id: nextId++,
      side,
      friend: f,
      style,
      text,
      pic,
      picScale: opts.picScale ?? 1,
      fontScale: opts.fontScale ?? 1,
      hue: opts.hue ?? 210,
      speak: opts.speak ?? text,
      measured: false,
      lines: [],
      w: 0,
      h: 0,
      ps: 0,
      fsz: fs,
      y: Number.NaN,
      vy: 0,
      ty: 0,
      born: clock,
      fromX: 0,
      fromY: 0,
    };
  }

  function addMine(style: Style, text: string, pic: PicId | null, from: { x: number; y: number }, opts: Partial<Pick<Bubble, "picScale" | "fontScale" | "hue" | "speak">> = {}): void {
    const b = makeBubble("me", friend, style, text, pic, opts);
    b.fromX = from.x;
    b.fromY = from.y;
    bubbles.push(b);
    trim();
  }

  function addFriend(f: Friend, style: Style, text: string, pic: PicId | null, opts: Partial<Pick<Bubble, "picScale" | "fontScale" | "hue" | "speak">> = {}): Bubble {
    const b = makeBubble("friend", f, style, text, pic, opts);
    bubbles.push(b);
    trim();
    if (style !== "typing") {
      bounceAt[f.id] = clock;
      talkUntil[f.id] = clock + clamp(text.length * 0.07, 0.6, 2.6);
    }
    return b;
  }

  function trim(): void {
    while (bubbles.length > 14) bubbles.shift();
  }

  /** Typing dots for `dur` seconds, then the real reply in their place. */
  function typingThen(f: Friend, dur: number, fn: () => void): void {
    const dots = addFriend(f, "typing", "", null);
    talkUntil[f.id] = clock + dur;
    later(dur, () => {
      const i = bubbles.indexOf(dots);
      if (i >= 0) bubbles.splice(i, 1);
      fn();
    });
  }

  function friendReply(f: Friend, r: Reply, upper: boolean): void {
    ding();
    addFriend(f, "text", upper ? r.text.toUpperCase() : r.text, null, { speak: r.text });
    voice(r.text, f);
    later(0.15, () => playKind(r.sound));
    if (r.sticker) {
      const s = r.sticker;
      later(0.3, () => addFriend(f, "sticker", "", s));
    }
  }

  function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
    const out: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const tryLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(tryLine).width <= maxW) {
        line = tryLine;
        continue;
      }
      if (line) out.push(line);
      line = "";
      if (ctx.measureText(word).width <= maxW) {
        line = word;
        continue;
      }
      // A run of letters with no space (a child holding down a key): break it.
      let part = "";
      for (const ch of word) {
        if (ctx.measureText(part + ch).width > maxW && part) {
          out.push(part);
          part = ch;
        } else part += ch;
      }
      line = part;
    }
    if (line) out.push(line);
    return out.length ? out : [""];
  }

  const avatarR = () => clamp(fs * 1.05, 18, 32);

  function measure(ctx: CanvasRenderingContext2D, b: Bubble): void {
    b.measured = true;
    if (b.style === "letter") {
      const L = clamp(chat.h * 0.2, 48, 118) * (age === "baby" ? 1 : 0.8);
      b.fsz = L;
      b.w = L * 1.3;
      b.h = L * 1.3;
      return;
    }
    if (b.style === "sticker") {
      const s = clamp(chat.h * (age === "baby" ? 0.3 : 0.24), 60, 160);
      b.w = s;
      b.h = s;
      b.ps = s;
      return;
    }
    if (b.style === "typing") {
      b.w = fs * 3.4;
      b.h = fs * 2;
      return;
    }
    const f = fs * b.fontScale;
    b.fsz = f;
    const pad = f * 0.65;
    const ps = b.pic ? f * 2.2 * b.picScale : 0;
    const maxText = Math.max(f * 3, chat.w * 0.78 - avatarR() * 2 - ps - pad * 2);
    ctx.font = font(f);
    b.lines = b.text ? wrapText(ctx, b.text, maxText) : [];
    let tw = 0;
    for (const l of b.lines) tw = Math.max(tw, ctx.measureText(l).width);
    const lh = f * 1.22;
    b.ps = ps;
    b.w = pad * 2 + (ps ? ps + (tw ? pad * 0.6 : 0) : 0) + tw;
    b.h = Math.max(ps, b.lines.length * lh) + pad * 2;
  }

  function bubbleX(b: Bubble): number {
    return b.side === "me"
      ? chat.x + chat.w - 10 - avatarR() * 2 - 8 - b.w
      : chat.x + 10 + avatarR() * 2 + 8;
  }

  // --- layout --------------------------------------------------------------------

  function span(y0: number, y1: number, x0: number, x1: number): [number, number] {
    let l = x0;
    let r = x1;
    if (y0 < CORNER || y1 > h - CORNER) {
      l = Math.max(l, CORNER + 4);
      r = Math.min(r, w - CORNER - 4);
    }
    return [l, r];
  }

  function unitFor(row: readonly Spec[], y: number, rowH: number, x0: number, x1: number, maxUnit: number): number {
    const [l, r] = span(y, y + rowH, x0, x1);
    const total = row.reduce((s, k) => s + k.weight, 0);
    return Math.max(10, Math.min(maxUnit, (r - l - gap * (row.length - 1)) / total));
  }

  function placeRow(row: readonly Spec[], y: number, rowH: number, x0: number, x1: number, unit: number): void {
    const [l, r] = span(y, y + rowH, x0, x1);
    const total = row.reduce((s, k) => s + k.weight, 0);
    const width = unit * total + gap * (row.length - 1);
    let x = (l + r) / 2 - width / 2;
    for (const s of row) {
      const kw = unit * s.weight;
      keys.push({
        kind: s.kind,
        value: s.value,
        hue: s.hue,
        pic: s.pic ?? null,
        x,
        y,
        w: kw,
        h: rowH,
        press: 0,
        wobble: 0,
        born: clock,
        order: keys.length,
        used: false,
        index: s.index ?? -1,
      });
      x += kw + gap;
    }
  }

  /** Rows of keys with one shared key size, each row centred and clear of the corners. */
  function grid(rows: readonly (readonly Spec[])[], top: number, rowH: number, x0: number, x1: number, maxUnit: number): void {
    let unit = maxUnit;
    rows.forEach((row, i) => {
      unit = Math.min(unit, unitFor(row, top + i * (rowH + gap), rowH, x0, x1, maxUnit));
    });
    rows.forEach((row, i) => placeRow(row, top + i * (rowH + gap), rowH, x0, x1, unit));
  }

  function layout(animate: boolean): void {
    const oldBorn = new Map<string, number>();
    if (!animate) for (const k of keys) oldBorn.set(`${k.kind}:${k.value}:${k.index}`, k.born);
    keys = [];
    composer = null;
    land = w > h * 1.2;
    gap = clamp(Math.min(w, h) * 0.014, 6, 12);
    fs = clamp(Math.min(land ? w * 0.46 : w, h) * 0.05, 17, 30);
    const pad = 10;
    const leftW = w * 0.46;

    if (phase === "pick") {
      const area: Rect = { x: pad, y: TOP_SAFE + 4, w: w - pad * 2, h: h - TOP_SAFE - CORNER - 10 };
      const cols = land ? 4 : 2;
      const rows = land ? 1 : 2;
      const cell = Math.min((area.w - gap * (cols - 1)) / cols, (area.h - gap * (rows - 1)) / rows, 280);
      const specs: Spec[][] = chunk(
        FRIENDS.map((f) => ({ kind: "pick" as const, value: f.id, hue: f.hue, weight: 1 })),
        cols,
      );
      const top = area.y + (area.h - (rows * cell + (rows - 1) * gap)) / 2;
      grid(specs, top, cell, area.x, area.x + area.w, cell);
      chat = { x: pad, y: CHAT_TOP, w: w - pad * 2, h: 10 };
      panel = { x: 0, y: h, w, h: 0 };
    } else if (age === "baby") {
      const letters = babyLetters(level, babyRot);
      const specs: Spec[] = letters.map((L, i): Spec => ({ kind: "letter", value: L, hue: CANDY[(i * 2 + babyRot * 3) % CANDY.length], weight: 1 }));
      if (land) {
        panel = { x: leftW, y: TOP_SAFE + 2, w: w - leftW - pad, h: h - TOP_SAFE - 2 - pad };
        const rowH = Math.min(200, (panel.h - gap) / 2);
        grid(chunk(specs, 3), panel.y + (panel.h - (rowH * 2 + gap)) / 2, rowH, panel.x, panel.x + panel.w, rowH * 1.05);
        chat = { x: pad, y: CHAT_TOP, w: leftW - pad * 2, h: h - CHAT_TOP - pad };
      } else {
        const bsz = clamp(Math.min((w - pad * 2 - gap * 2) / 3, h * 0.16), 90, 200);
        const top = h - CORNER - 6 - bsz * 2 - gap;
        grid(chunk(specs, 3), top, bsz, pad, w - pad, bsz * 1.1);
        panel = { x: 0, y: top - 16, w, h: h - top + 16 };
        chat = { x: pad, y: CHAT_TOP, w: w - pad * 2, h: top - 16 - CHAT_TOP - 6 };
      }
    } else if (age === "toddler") {
      const n = cards.length;
      const cardSpecs: Spec[] = cards.map((c, i): Spec => ({ kind: "card", value: c.word, pic: c.pic, hue: CANDY[(i * 3 + 1) % CANDY.length], weight: 1 }));
      const friendsSpec: Spec = { kind: "friends", value: "friends", hue: 280, weight: 1.35 };
      if (land) {
        panel = { x: leftW, y: TOP_SAFE + 2, w: w - leftW - pad, h: h - TOP_SAFE - 2 - pad };
        const cols = n <= 4 ? 4 : n <= 6 ? 3 : 4;
        const cardRows = Math.ceil(n / cols);
        const R = cardRows + 1;
        const rowH = Math.min(170, (panel.h - gap * (R - 1)) / R);
        grid(chunk(cardSpecs, cols), panel.y, rowH, panel.x, panel.x + panel.w, rowH * 1.15);
        const letters = lettersForCards(cards, 3).map((L, i): Spec => ({ kind: "letter", value: L, hue: CANDY[(i * 2 + 5) % CANDY.length], weight: 1 }));
        grid([[...letters, friendsSpec]], panel.y + cardRows * (rowH + gap), rowH, panel.x, panel.x + panel.w, rowH);
        chat = { x: pad, y: CHAT_TOP, w: leftW - pad * 2, h: h - CHAT_TOP - pad };
      } else {
        const bandY = h - CORNER + 8;
        grid([[{ ...friendsSpec, weight: 1 }]], bandY, CORNER - 8 - pad, pad, w - pad, 230);
        const letters = lettersForCards(cards, w < 500 ? 4 : 5).map((L, i): Spec => ({ kind: "letter", value: L, hue: CANDY[(i * 2 + 5) % CANDY.length], weight: 1 }));
        const lh = clamp(w * 0.2, 86, 112);
        const lettersY = h - CORNER - 6 - lh;
        grid([letters], lettersY, lh, pad, w - pad, lh * 1.1);
        const cols = n <= 4 ? 2 : n <= 6 ? 3 : 4;
        const rows = Math.ceil(n / cols);
        const cw = (w - pad * 2 - gap * (cols - 1)) / cols;
        const ch = clamp(Math.min(cw, (h * 0.62 - CORNER - lh - gap * (rows + 1)) / rows), 90, 190);
        const top = lettersY - gap - rows * (ch + gap) + gap;
        grid(chunk(cardSpecs, cols), top, ch, pad, w - pad, Math.min(cw, ch * 1.15));
        panel = { x: 0, y: top - 14, w, h: h - top + 14 };
        chat = { x: pad, y: CHAT_TOP, w: w - pad * 2, h: top - 14 - CHAT_TOP - 6 };
      }
    } else {
      const c = current();
      const build = !!c && c.mode === "build";
      const composerH = clamp(h * 0.075, 52, 80);
      // A real phone keyboard: QWERTY where a child will meet it everywhere
      // else, with the page key at the left of the bottom row like a phone's.
      const hueOf = (L: string) => CANDY[ALPHABET.indexOf(L) % CANDY.length];
      const modeSpec: Spec = { kind: "mode", value: kidPage === "abc" ? "emoji" : "abc", hue: 280, weight: 1.15 };
      const letterRows: Spec[][] = QWERTY.map((row, ri) => {
        const line: Spec[] = row.split("").map((L): Spec => ({ kind: "letter", value: L, hue: hueOf(L), weight: 1 }));
        return ri === 2 ? [modeSpec, ...line] : line;
      });
      const emojiRows: Spec[][] = chunk(
        EMOJI_KEYS.map((pic, i): Spec => ({ kind: "emoji", value: pic, pic, hue: CANDY[(i * 3) % CANDY.length], weight: 1 })),
        6,
      );
      emojiRows.push([modeSpec]);
      const rowsL: Spec[][] = kidPage === "emoji" ? emojiRows : letterRows;
      const widestRow = rowsL.reduce((m, r) => Math.max(m, r.length), 1);
      const spaceSpec: Spec = { kind: "space", value: " ", hue: 220, weight: land ? 3.2 : 1 };
      const tileSpecs: Spec[] = build && c ? c.tiles.map((L, i): Spec => ({ kind: "tile", value: L, hue: 38, weight: 1, index: i })) : [];
      let compRect: Rect;
      if (land) {
        // Above the bottom band, so it can use the column's full width.
        const cy = h - CORNER - 4 - composerH;
        compRect = { x: pad, y: cy, w: leftW - pad * 2, h: composerH };
        chat = { x: pad, y: CHAT_TOP, w: leftW - pad * 2, h: cy - 10 - CHAT_TOP };
        panel = { x: leftW, y: TOP_SAFE + 2, w: w - leftW - pad, h: h - TOP_SAFE - 2 - pad };
        const nRows = rowsL.length + 1;
        const kh = Math.min(84, (panel.h - gap * (nRows - 1)) / nRows);
        const unit = Math.min((panel.w - gap * (widestRow - 1)) / widestRow, kh * 1.25);
        if (build) {
          const per = Math.min(4, tileSpecs.length);
          const tr = chunk(tileSpecs, per);
          const ts = Math.min(120, (panel.h - gap * (tr.length - 1)) / tr.length, (panel.w - gap * (per - 1)) / per);
          grid(tr, panel.y + (panel.h - (tr.length * ts + (tr.length - 1) * gap)) / 2, ts, panel.x, panel.x + panel.w, ts);
        } else {
          grid([...rowsL, [spaceSpec]], panel.y, kh, panel.x, panel.x + panel.w, unit);
        }
      } else {
        const nRows = rowsL.length;
        const avail = (w - pad * 2 - gap * (widestRow - 1)) / widestRow;
        // Three QWERTY rows need more height than two alphabetical ones, so the
        // keyboard may take a bit more of the screen; the chat shrinks to suit.
        let kh = clamp(avail * 1.35, 46, 88);
        kh = Math.max(40, Math.min(kh, (h * 0.58 - CORNER - composerH) / nRows - gap));
        const bottom = h - CORNER - 6;
        const top = bottom - nRows * kh - (nRows - 1) * gap;
        if (build) {
          const per = tileSpecs.length <= 5 ? tileSpecs.length : Math.ceil(tileSpecs.length / 2);
          const tr = chunk(tileSpecs, per);
          const ts = Math.min(120, (bottom - top - gap * (tr.length - 1)) / tr.length, (w - pad * 2 - gap * (per - 1)) / per);
          grid(tr, top + (bottom - top - (tr.length * ts + (tr.length - 1) * gap)) / 2, ts, pad, w - pad, ts);
        } else {
          grid(rowsL, top, kh, pad, w - pad, avail);
          grid([[spaceSpec]], h - CORNER + 8, CORNER - 8 - pad, pad, w - pad, Math.min(440, w));
        }
        compRect = { x: pad, y: top - gap - composerH, w: w - pad * 2, h: composerH };
        panel = { x: 0, y: compRect.y - 12, w, h: h - compRect.y + 12 };
        chat = { x: pad, y: CHAT_TOP, w: w - pad * 2, h: compRect.y - 12 - CHAT_TOP - 4 };
      }
      composer = compRect;
      const d = compRect.h - 10;
      const sendR: Rect = { x: compRect.x + compRect.w - 5 - d * 1.15, y: compRect.y + 5, w: d * 1.15, h: d };
      const delR: Rect = { x: sendR.x - gap - d * 1.05, y: compRect.y + 5, w: d * 1.05, h: d };
      for (const [kind, r, hue] of [["del", delR, 12], ["send", sendR, 140]] as const) {
        keys.push({ kind, value: kind, hue, pic: null, ...r, press: 0, wobble: 0, born: clock, order: keys.length, used: false, index: -1 });
      }
    }
    if (!animate) {
      for (const k of keys) k.born = oldBorn.get(`${k.kind}:${k.value}:${k.index}`) ?? -9;
    }
    // Tiles already used in this word stay used across a relayout.
    if (age === "kid") for (const k of keys) if (k.kind === "tile" && usedOrder.includes(k.index)) k.used = true;
    for (const b of bubbles) b.measured = false;
  }

  // --- flows ------------------------------------------------------------------------

  function enterChat(f: Friend): void {
    friend = f;
    phase = "chat";
    bubbles.length = 0;
    lastProgress = clock;
    layout(true);
    if (age === "toddler") {
      ask = null;
      typingThen(friend, 0.8, () => {
        ding();
        addFriend(friend, "text", "HI!", null, { speak: "Hi! Let's talk!" });
        voice("Hi! Let's talk!");
        playKind(friend.sound);
        later(0.3, () => addFriend(friend, "sticker", "", "hand"));
      });
    } else if (age === "kid") {
      kidStage = "intro";
      typed = "";
      typingThen(friend, 1, () => {
        ding();
        addFriend(friend, "text", friend.hello, null);
        voice(friend.hello);
        playKind(friend.sound);
        kidStage = "free";
        freeDeadline = clock + FREE_CHAT_WAIT;
        lastProgress = clock;
      });
    }
  }

  function milestone(every: number, stars: number): void {
    const count = age === "baby" ? babyTaps : sentCount;
    if (milestoneDue(count, every, lastMilestone, clock)) {
      lastMilestone = clock;
      live.current.onWin(stars, { keepPlaying: true });
      if (age === "toddler") {
        later(2.2, () => {
          cards = rotateCard(cards, seed + sentCount);
          layout(true);
        });
      }
    }
  }

  // babies
  function babyTap(k: Key): void {
    const L = k.value;
    addMine("letter", L, null, { x: k.x + k.w / 2, y: k.y + k.h / 2 }, { hue: k.hue });
    pop(1.15);
    say(L, { pitch: 1.3, rate: 0.9 });
    babyTaps++;
    lastProgress = clock;
    parts.burst(k.x + k.w / 2, k.y + k.h / 2, { count: 10, speed: [120, 320], size: [3, 7], life: [0.4, 0.8], hues: [k.hue, 52], shapes: ["star", "heart", "dot"], gravity: 200 });
    const f = FRIENDS[babyFriend++ % FRIENDS.length];
    const sticker = babySticker(level, babyTaps);
    later(0.28, () => {
      addFriend(f, "sticker", "", sticker);
      playKind("giggle");
    });
    if (babyTaps % babyRotateEvery(level) === 0) {
      later(0.7, () => {
        babyRot++;
        layout(true);
        playKind("twinkle");
      });
    }
    milestone(10, 1);
  }

  // toddlers
  function postAsk(a: Ask): void {
    ask = a;
    askWrong = 0;
    askSince = clock + 0.8;
    typingThen(friend, 0.8, () => {
      ding();
      addFriend(friend, "text", a.showPicture ? `${a.word}?` : `SEND ME ${a.word}!`, a.showPicture ? a.pic : null, {
        picScale: 1.4,
        fontScale: 1.2,
        speak: `Can you send ${a.word.toLowerCase()}?`,
      });
      voice(`Can you send ${a.word.toLowerCase()}?`);
      askSince = clock;
    });
  }

  function toddlerSend(k: Key): void {
    const from = { x: k.x + k.w / 2, y: k.y + k.h / 2 };
    sentCount++;
    turn++;
    lastProgress = clock;
    whoosh();
    if (k.kind === "letter") {
      addMine("letter", k.value, null, from, { hue: k.hue });
      say(k.value, { pitch: 1.3, rate: 0.9 });
      const r = letterReply(k.value);
      typingThen(friend, 0.7, () => friendReply(friend, r, true));
    } else {
      const card = cards.find((c) => c.word === k.value);
      if (!card) return;
      addMine("text", card.word, card.pic, from, { picScale: 1.15, fontScale: 1.25 });
      say(card.word.toLowerCase(), { pitch: 1.3, rate: 0.9 });
      if (ask && ask.word === card.word) {
        const word = card.word;
        ask = null;
        askWrong = 0;
        typingThen(friend, 0.7, () => {
          ding();
          addFriend(friend, "text", "YAY! YOU FOUND IT!", null, { speak: `Yay! You found ${word.toLowerCase()}!` });
          voice(`Yay! You found ${word.toLowerCase()}!`);
          cheer(4);
          parts.burst(chat.x + chat.w / 2, chat.y + chat.h * 0.6, { count: 40, speed: [200, 520], size: [4, 9], life: [0.8, 1.5], shapes: ["confetti", "star", "heart"], gravity: 420 });
          later(0.3, () => addFriend(friend, "sticker", "", card.sticker));
        });
      } else {
        if (ask) {
          askWrong++;
          if (askWrong >= 4 && !struggled) {
            struggled = true;
            live.current.onStruggle();
          }
        }
        const r = toddlerReply(card.word);
        typingThen(friend, 0.7, () => {
          friendReply(friend, r, true);
          const still = ask;
          if (still) {
            later(1.8, () => {
              if (ask !== still) return;
              addFriend(friend, "text", still.showPicture ? `${still.word}?` : `WHERE IS ${still.word}?`, still.showPicture ? still.pic : null, { picScale: 1.2, speak: `Where is ${still.word.toLowerCase()}?` });
              voice(`Where is ${still.word.toLowerCase()}?`);
            });
          }
        });
      }
    }
    if (!ask) {
      const a = toddlerAsk(level, turn, cards, seed);
      if (a) later(2.4, () => {
        if (!ask && phase === "chat") postAsk(a);
      });
    }
    milestone(5, 2);
  }

  // kids
  function startChallenge(): void {
    const c = challenges[ci];
    if (!c) return;
    typed = "";
    usedOrder = [];
    wrongInWord = 0;
    kidStage = "wait";
    typingThen(friend, 0.9, () => {
      ding();
      addFriend(friend, "text", challengeLine(c), c.pic, {
        picScale: 1.6,
        speak: c.mode === "spell" ? `Can you spell ${c.word.toLowerCase()}?` : `Make the word ${c.word.toLowerCase()}!`,
      });
      voice(c.mode === "spell" ? `Can you spell ${c.word.toLowerCase()}?` : `Make the word ${c.word.toLowerCase()}!`);
      kidStage = "challenge";
      lastProgress = clock;
      layout(c.mode === "build");
    });
  }

  function kidFreeSend(from: { x: number; y: number }): void {
    const text = typed.trim();
    if (!text) return;
    addMine("text", text, null, from);
    whoosh();
    say(text.toLowerCase(), { pitch: 1.3, rate: 0.95 });
    typed = "";
    kidStage = "wait";
    const r = replyFor(text, friend);
    typingThen(friend, 1.1, () => {
      friendReply(friend, r, false);
      later(2.2, startChallenge);
    });
  }

  function kidChallengeSend(c: Challenge, from: { x: number; y: number }): void {
    addMine("text", c.word, c.pic, from, { picScale: 1.15, fontScale: 1.3 });
    whoosh();
    typed = "";
    usedOrder = [];
    kidStage = "wait";
    const n = ci;
    ci++;
    const wasBuild = c.mode === "build";
    if (wasBuild) layout(true);
    typingThen(friend, 0.8, () => {
      ding();
      const line = celebrateLine(c.word, n);
      addFriend(friend, "text", line, null);
      voice(line);
      cheer(3);
      parts.burst(chat.x + chat.w / 2, chat.y + chat.h * 0.55, { count: 44, speed: [200, 560], size: [4, 9], life: [0.8, 1.6], shapes: ["confetti", "star", "heart"], gravity: 420 });
      later(0.3, () => addFriend(friend, "sticker", "", n % 2 ? "heart" : "star"));
      if (ci < challenges.length) later(2.2, startChallenge);
      else {
        kidStage = "done";
        later(1.9, () => {
          if (won) return;
          won = true;
          live.current.onWin(starsFor(mistakes, challenges.length));
        });
      }
    });
  }

  function wrongKey(k: Key): void {
    k.wobble = 1;
    softNo();
    mistakes++;
    wrongInWord++;
    if (wrongInWord >= STRUGGLE_WRONG && !struggled) {
      struggled = true;
      live.current.onStruggle();
    }
  }

  function kidKey(k: Key): void {
    const c = current();
    const from = composer ? { x: composer.x + composer.w * 0.4, y: composer.y + composer.h / 2 } : { x: k.x, y: k.y };
    if (kidStage === "free") {
      freeDeadline = clock + FREE_CHAT_WAIT;
      if (k.kind === "letter" || k.kind === "space") {
        const next = normalizeTyped(typed + k.value);
        if (next === typed) {
          k.wobble = 0.6;
          softNo();
          return;
        }
        typed = next;
        typedAt = clock;
        lastProgress = clock;
        keyClick(ALPHABET.indexOf(k.value) + 2);
      } else if (k.kind === "del") {
        typed = typed.slice(0, -1);
        lastProgress = clock;
        keyClick(1);
      } else if (k.kind === "send") {
        if (!typed.trim()) {
          k.wobble = 1;
          softNo();
          return;
        }
        kidFreeSend(from);
      }
      return;
    }
    // The page key and the emoji always work, whatever the chat is doing — a
    // child should never press a key that does nothing.
    if (k.kind === "mode") {
      kidPage = kidPage === "abc" ? "emoji" : "abc";
      keyClick(6);
      layout(true);
      return;
    }
    if (k.kind === "emoji") {
      sendEmoji(k);
      return;
    }
    if (kidStage !== "challenge" || !c) {
      // Waiting for the friend: the key still answers, it just types nothing.
      keyClick(3);
      return;
    }
    if (k.kind === "letter" || k.kind === "tile") {
      if (k.used) return;
      if (acceptLetter(c.word, typed, k.value)) {
        typed += k.value;
        typedAt = clock;
        lastProgress = clock;
        note(typed.length + 4, { type: "triangle", duration: 0.4, gain: 0.2 });
        if (k.kind === "tile") {
          k.used = true;
          usedOrder.push(k.index);
        }
        if (composer) {
          parts.burst(composer.x + composer.w * 0.35, composer.y + composer.h / 2, { count: 8, speed: [80, 220], size: [2, 5], life: [0.3, 0.6], hues: [52, 195, k.hue], shapes: ["star", "dot"], gravity: 0 });
        }
        if (typed === c.word) {
          say(c.word.toLowerCase(), { pitch: 1.3, rate: 0.9 });
          playKind("twinkle");
        }
      } else wrongKey(k);
    } else if (k.kind === "space") {
      k.wobble = 0.6;
      softNo();
    } else if (k.kind === "del") {
      if (!typed) return;
      typed = typed.slice(0, -1);
      keyClick(1);
      const back = usedOrder.pop();
      if (back !== undefined) for (const t of keys) if (t.kind === "tile" && t.index === back) t.used = false;
    } else if (k.kind === "send") {
      if (typed === c.word) kidChallengeSend(c, from);
      else {
        k.wobble = 1;
        softNo();
        say(c.word.toLowerCase(), { pitch: friend.pitch, rate: 0.8 });
      }
    }
  }

  // --- hints --------------------------------------------------------------------------

  /**
   * An emoji key: the child sends that picture and the friend answers it with
   * its own noise and a sticker back — the same warm loop the toddler cards
   * use, so nothing new can be got wrong. It never touches the spelling word
   * being typed, so a child can be silly mid-challenge and carry on after.
   */
  function sendEmoji(k: Key): void {
    if (!k.pic) return;
    const from = { x: k.x + k.w / 2, y: k.y + k.h / 2 };
    sentCount++;
    lastProgress = clock;
    whoosh();
    addMine("sticker", "", k.pic, from, { picScale: 1.1 });
    const pw = PICTURE_WORDS.find((p) => p.sticker === k.pic || p.pic === k.pic);
    if (pw) say(pw.word.toLowerCase(), { pitch: 1.3, rate: 0.9 });
    const r: Reply = pw
      ? { text: pw.reply, sticker: pw.sticker, sound: pw.sound }
      : { text: "I love it!", sticker: "heart", sound: "giggle" };
    typingThen(friend, 0.6, () => friendReply(friend, r, true));
  }

  function keyFor(kind: KeyKind, value: string): Key | null {
    for (const k of keys) if (k.kind === kind && k.value === value && !k.used) return k;
    return null;
  }

  /** The key to point at, and whether to show the bouncing hand (not just a glow). */
  function hint(): { key: Key; hand: boolean } | null {
    if (phase !== "chat") return null;
    const idle = clock - lastProgress;
    if (age === "baby") {
      if (idle < 6 || !keys.length) return null;
      return { key: keys[Math.floor(clock / 1.6) % keys.length], hand: true };
    }
    if (age === "toddler") {
      if (ask && clock - askSince > 4) {
        const k = keyFor("card", ask.word);
        return k ? { key: k, hand: true } : null;
      }
      if (idle > 7) {
        const cardKeys = keys.filter((k) => k.kind === "card");
        if (cardKeys.length) return { key: cardKeys[Math.floor(clock / 2) % cardKeys.length], hand: true };
      }
      return null;
    }
    const c = current();
    if (kidStage === "free") {
      if (idle < 3.5) return null;
      if (typed.length < 2 && "HI".startsWith(typed)) {
        const k = keyFor("letter", "HI"[typed.length]);
        return k ? { key: k, hand: true } : null;
      }
      const s = keyFor("send", "send");
      return typed.trim() && s ? { key: s, hand: true } : null;
    }
    if (!c) return null;
    const delay = level <= 2 ? 3 : 6;
    if (typed === c.word) {
      const s = keyFor("send", "send");
      return s && (idle > 1.5 || level <= 2) ? { key: s, hand: idle > 1.5 } : null;
    }
    const want = c.word[typed.length];
    const k = keyFor(c.mode === "build" ? "tile" : "letter", want);
    if (!k) return null;
    if (idle > delay || wrongInWord >= 3) return { key: k, hand: true };
    if (level <= 1) return { key: k, hand: false };
    return null;
  }

  // --- input ----------------------------------------------------------------------------

  function hitKey(x: number, y: number): Key | null {
    let best: Key | null = null;
    let bestD = 14 * 14;
    for (const k of keys) {
      if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k;
      const dx = Math.max(k.x - x, 0, x - (k.x + k.w));
      const dy = Math.max(k.y - y, 0, y - (k.y + k.h));
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best;
  }

  function tapChat(p: GamePointer): void {
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      if (!b.measured || b.style === "typing") continue;
      const bx = bubbleX(b);
      if (p.x >= bx && p.x <= bx + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        b.born = clock - 0.2;
        if (b.style === "sticker") playKind("boing");
        else if (b.side === "friend") voice(b.speak, b.friend);
        else say(b.speak.toLowerCase(), { pitch: 1.3, rate: 0.9 });
        return;
      }
    }
    if (age === "baby") {
      parts.burst(p.x, p.y, { count: 8, speed: [60, 180], size: [2, 5], life: [0.4, 0.7], shapes: ["star", "heart"], gravity: 0 });
      note(Math.floor(rand(0, 8)), { type: "sine", duration: 0.4, gain: 0.14 });
    }
  }

  function down(p: GamePointer): void {
    if (live.current.paused) return;
    // The arcade's corners and home bubble are never ours to answer.
    if ((p.x < CORNER || p.x > w - CORNER) && (p.y < CORNER || p.y > h - CORNER)) return;
    if (p.y < 96 && Math.abs(p.x - w / 2) < 90) return;
    const k = hitKey(p.x, p.y);
    if (!k) {
      if (phase === "chat") tapChat(p);
      return;
    }
    if (clock - k.born < 0.15) return;
    k.press = 1;
    if (phase === "pick") {
      if (picking) return;
      const f = FRIENDS.find((x) => x.id === k.value) ?? FRIENDS[0];
      picking = f;
      pickAt = clock;
      playKind(f.sound);
      voice(f.name, f);
      parts.burst(k.x + k.w / 2, k.y + k.h / 2, { count: 26, speed: [160, 420], size: [3, 8], life: [0.6, 1.1], hues: [f.hue, f.hue + 30, 52], shapes: ["star", "heart", "dot"], gravity: 160 });
      later(0.55, () => {
        picking = null;
        enterChat(f);
      });
      return;
    }
    if (age === "baby") babyTap(k);
    else if (age === "toddler") {
      if (k.kind === "friends") {
        keyClick(4);
        ask = null;
        // Replies still on their way belong to the old friend's chat.
        timers.length = 0;
        phase = "pick";
        layout(true);
        return;
      }
      toddlerSend(k);
    } else kidKey(k);
  }

  // --- drawing --------------------------------------------------------------------------

  const sprites = new Map<string, HTMLCanvasElement>();
  function picSprite(id: PicId, size: number): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const s = Math.max(16, Math.round(size / 8) * 8);
    const key = `${id}:${s}`;
    const hit = sprites.get(key);
    if (hit) return hit;
    if (sprites.size > 140) sprites.clear();
    const c = document.createElement("canvas");
    c.width = s * 2;
    c.height = s * 2;
    const g = c.getContext("2d");
    if (!g) return null;
    g.scale(2, 2);
    drawPic(g, id, s / 2, s / 2, s, 0);
    sprites.set(key, c);
    return c;
  }

  function blit(ctx: CanvasRenderingContext2D, id: PicId, cx: number, cy: number, size: number): void {
    const sp = picSprite(id, size);
    if (sp) ctx.drawImage(sp, cx - size / 2, cy - size / 2, size, size);
  }

  function blinkOf(t: number, phaseOff: number): number {
    const k = (t + phaseOff) % 3.7;
    return k < 0.13 ? 0.12 : 1;
  }

  function avatar(ctx: CanvasRenderingContext2D, f: Friend, x: number, y: number, r: number, t: number): void {
    const talking = clock < (talkUntil[f.id] ?? 0);
    const talk = talking ? 0.5 + 0.5 * Math.abs(Math.sin(t * 14)) : 0;
    const since = clock - (bounceAt[f.id] ?? -9);
    const hop = since < 0.6 ? Math.sin((since / 0.6) * Math.PI) * r * 0.35 * motion : 0;
    ctx.fillStyle = "rgba(10,5,40,0.25)";
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.95, r * 0.75, r * 0.18, 0, 0, TAU);
    ctx.fill();
    drawFriend(ctx, f, x, y - hop + Math.sin(t * 2 + f.hue) * r * 0.04 * motion, r, t, talk, blinkOf(t, f.hue * 0.01));
  }

  function drawBackground(ctx: CanvasRenderingContext2D, t: number, hue: number): void {
    const g = ctx.createLinearGradient(0, 0, w * 0.3, h);
    g.addColorStop(0, hsl(hue + 25, 72, 40));
    g.addColorStop(0.55, hsl(hue, 70, 28));
    g.addColorStop(1, hsl(hue - 25, 72, 18));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.15, h * 0.1, Math.max(w, h) * 0.5, hsl(hue + 60, 90, 70, 0.35));
    glow(ctx, w * 0.9, h * 0.55, Math.max(w, h) * 0.45, hsl(hue - 40, 90, 65, 0.25));
    for (const b of bokeh) {
      const y = (((b.y - t * b.speed * motion) % (h + 80)) + h + 80) % (h + 80) - 40;
      const x = b.x + Math.sin(t * 0.4 + b.phase) * 14 * motion;
      glow(ctx, x, y, b.r, hsl(hue + b.hue, 90, 80, 0.5), 0.35);
    }
    // A faint doodle wallpaper: tiny hearts and stars drifting, like a messenger theme.
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    for (let i = 0; i < 14; i++) {
      const x = (i * 97 + 30) % Math.max(1, w);
      const y = ((i * 61 + t * 6 * motion) % (h + 40)) - 20;
      if (i % 2) {
        heart(ctx, x, y, 16);
        ctx.fill();
      } else {
        star(ctx, x, y, 9, 4, 5);
        ctx.fill();
      }
    }
  }

  /** The child's own round avatar — their photo when they have one. */
  function meAvatar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number): void {
    const kid = getKid();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.94, 0, TAU);
    ctx.clip();
    drawCharacter(ctx, {
      x,
      y,
      size: r * 3.9,
      t,
      look: { ...kid.look, hat: "none" },
      photo: getPhoto(),
      expression: "happy",
      headOnly: true,
    });
    ctx.restore();
  }

  function drawBubble(ctx: CanvasRenderingContext2D, b: Bubble, t: number, newestFriend: Map<string, number>): void {
    const sx = bubbleX(b);
    const sy = b.y;
    const fade = clamp((sy + b.h - chat.y) / (b.h * 0.6 + 24), 0, 1);
    if (fade <= 0) return;
    const k = clamp((clock - b.born) / (0.42 * (env.reduced ? 0.6 : 1)), 0, 1);
    const e = easeOutBack(k);
    let px = sx;
    let py = sy;
    let sc = 1;
    let ax = b.w / 2;
    let ay = b.h / 2;
    if (b.side === "me") {
      px = lerp(b.fromX - b.w / 2, sx, e);
      py = lerp(b.fromY - b.h / 2, sy, e);
      sc = lerp(0.35, 1, e);
    } else {
      sc = Math.max(0.01, e);
      ax = 0;
      ay = b.h;
    }
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(px + ax, py + ay);
    ctx.scale(sc, sc);
    ctx.translate(-ax, -ay);

    if (b.side === "friend") {
      const ar = avatarR();
      const latest = newestFriend.get(b.friend.id) === b.id;
      if (latest) avatar(ctx, b.friend, -8 - ar, b.h - ar, ar, t);
      else drawFriend(ctx, b.friend, -8 - ar, b.h - ar, ar, 0, 0, 1);
    } else {
      // The child's own face beside their own messages, like a real messenger
      // (owner, Dec 2026: the games must show the photo they uploaded).
      meAvatar(ctx, b.w + 8 + avatarR(), b.h - avatarR(), avatarR(), t);
    }

    if (b.style === "sticker") {
      const s = b.w;
      const age2 = clock - b.born;
      const wob = Math.sin(clock * 3 + b.id) * 0.07 * motion;
      const boing = age2 < 0.9 ? Math.sin(age2 * 14) * (0.9 - age2) * 0.25 * motion : 0;
      glow(ctx, s / 2, s / 2, s * 0.62, hsl(b.friend.hue + 40, 100, 75, 0.55));
      ctx.translate(s / 2, s / 2);
      ctx.rotate(wob);
      ctx.scale(1 + boing, 1 - boing);
      blit(ctx, b.pic ?? "star", 0, 0, s);
      ctx.restore();
      return;
    }

    const r = Math.min(b.h / 2, b.fsz * 1.1, 34);
    const me = b.side === "me";
    const top = me ? hsl(b.style === "letter" ? b.hue : 200, 95, 64) : "#ffffff";
    const bottom = me ? hsl(b.style === "letter" ? b.hue + 25 : 232, 88, 52) : hsl(b.friend.hue, 75, 88);
    rrFill(ctx, 0, 5, b.w, b.h, r, "rgba(15,5,50,0.28)");
    // Tail: two little blobs at the bottom corner, messenger style.
    const tx = me ? b.w - 4 : 4;
    circ(ctx, tx, b.h - 6, 9, bottom);
    circ(ctx, me ? b.w + 6 : -6, b.h + 2, 4.5, bottom);
    rrFill(ctx, 0, 0, b.w, b.h, r, lin(ctx, 0, b.h, top, bottom));
    rrFill(ctx, 5, 3, b.w - 10, b.h * 0.42, r * 0.8, me ? "rgba(255,255,255,0.26)" : "rgba(255,255,255,0.7)");

    if (b.style === "typing") {
      for (let i = 0; i < 3; i++) {
        const bob = Math.abs(Math.sin(clock * 6 - i * 0.7)) * fs * 0.28;
        circ(ctx, b.w / 2 + (i - 1) * fs * 0.8, b.h / 2 + fs * 0.08 - bob, fs * 0.26, hsl(b.friend.hue, 70, 50));
      }
    } else if (b.style === "letter") {
      ctx.font = font(b.fsz);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(20,10,60,0.35)";
      ctx.fillText(b.text, b.w / 2 + 2, b.h / 2 + 5);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(b.text, b.w / 2, b.h / 2 + 2);
    } else {
      const pad = b.fsz * 0.65;
      if (b.pic) blit(ctx, b.pic, pad + b.ps / 2, b.h / 2, b.ps);
      ctx.font = font(b.fsz);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = me ? "#ffffff" : hsl(b.friend.hue, 60, 24);
      const tx0 = pad + (b.ps ? b.ps + pad * 0.6 : 0);
      const lh = b.fsz * 1.22;
      b.lines.forEach((l, i) => ctx.fillText(l, tx0, b.h / 2 + (i - (b.lines.length - 1) / 2) * lh + b.fsz * 0.06));
    }
    ctx.restore();
  }

  function keyBody(ctx: CanvasRenderingContext2D, x: number, y: number, kw: number, kh: number, r: number, top: string, bottom: string, edge: string): void {
    rrFill(ctx, x, y + 5, kw, kh, r, edge);
    rrFill(ctx, x, y, kw, kh, r, lin(ctx, y, y + kh, top, bottom));
    rrFill(ctx, x + kw * 0.08, y + 3, kw * 0.84, kh * 0.4, r * 0.8, "rgba(255,255,255,0.3)");
  }

  function drawKey(ctx: CanvasRenderingContext2D, k: Key, t: number, ready: boolean): void {
    const appear = clamp((clock - k.born - k.order * 0.03) / 0.38, 0, 1);
    if (appear <= 0) return;
    const sc = (env.reduced ? appear : easeOutBack(appear)) * (1 - 0.12 * k.press);
    const cx = k.x + k.w / 2 + Math.sin(clock * 40) * k.wobble * 9;
    const cy = k.y + k.h / 2 + k.press * 3;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc * (1 + 0.04 * k.press), sc);
    const x = -k.w / 2;
    const y = -k.h / 2;
    const r = Math.min(k.w, k.h) * 0.26;
    const m = Math.min(k.w, k.h);
    if (k.used) ctx.globalAlpha = 0.22;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    switch (k.kind) {
      case "letter": {
        keyBody(ctx, x, y, k.w, k.h, r, hsl(k.hue, 95, 70), hsl(k.hue, 85, 50), hsl(k.hue, 70, 30));
        ctx.font = font(m * 0.56);
        ctx.fillStyle = "rgba(30,10,60,0.35)";
        ctx.fillText(k.value, 1.5, 3);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(k.value, 0, 1);
        break;
      }
      case "tile": {
        keyBody(ctx, x, y, k.w, k.h, r * 0.7, "#fff3cf", "#f2c97a", "#b07a2a");
        ctx.font = font(m * 0.58);
        ctx.fillStyle = "#6b3a12";
        ctx.fillText(k.value, 0, 2);
        break;
      }
      case "card": {
        keyBody(ctx, x, y, k.w, k.h, r * 0.7, "#ffffff", hsl(k.hue, 80, 90), hsl(k.hue, 60, 45));
        ctx.strokeStyle = hsl(k.hue, 85, 60);
        ctx.lineWidth = 4;
        rr(ctx, x + 2, y + 2, k.w - 4, k.h - 4, r * 0.65);
        ctx.stroke();
        const ps = Math.min(k.w * 0.72, k.h * 0.6);
        if (k.pic) blit(ctx, k.pic, 0, y + k.h * 0.39, ps);
        let fsz = clamp(k.h * 0.17, 12, 26);
        ctx.font = font(fsz);
        const tw = ctx.measureText(k.value).width;
        if (tw > k.w * 0.88) {
          fsz *= (k.w * 0.88) / tw;
          ctx.font = font(fsz);
        }
        ctx.fillStyle = hsl(k.hue, 60, 28);
        ctx.fillText(k.value, 0, y + k.h * 0.84);
        break;
      }
      case "emoji": {
        keyBody(ctx, x, y, k.w, k.h, r * 0.8, "#ffffff", hsl(k.hue, 85, 90), hsl(k.hue, 60, 45));
        if (k.pic) blit(ctx, k.pic, 0, 0, Math.min(k.w, k.h) * 0.74);
        break;
      }
      case "mode": {
        // The phone's "123 / emoji" key: a smiley to go to the pictures, ABC
        // to come back. Drawn, never an unlabelled icon.
        const toEmoji = k.value === "emoji";
        keyBody(ctx, x, y, k.w, k.h, r, hsl(282, 85, 76), hsl(276, 70, 56), hsl(272, 60, 32));
        if (toEmoji) {
          const f = m * 0.3;
          ctx.fillStyle = "#fff07a";
          ctx.beginPath();
          ctx.arc(0, -m * 0.04, f, 0, TAU);
          ctx.fill();
          ctx.fillStyle = "#4a2a0a";
          ctx.beginPath();
          ctx.arc(-f * 0.36, -m * 0.04 - f * 0.22, f * 0.14, 0, TAU);
          ctx.arc(f * 0.36, -m * 0.04 - f * 0.22, f * 0.14, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = "#4a2a0a";
          ctx.lineWidth = Math.max(2, f * 0.17);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(0, -m * 0.04 + f * 0.05, f * 0.5, 0.35, Math.PI - 0.35);
          ctx.stroke();
        } else {
          ctx.font = font(m * 0.36);
          ctx.fillStyle = "rgba(30,10,60,0.35)";
          ctx.fillText("ABC", 1.5, 3);
          ctx.fillStyle = "#ffffff";
          ctx.fillText("ABC", 0, 1);
        }
        break;
      }
      case "space": {
        keyBody(ctx, x, y, k.w, k.h, r, "rgba(255,255,255,0.95)", hsl(220, 60, 86), hsl(230, 40, 50));
        ctx.strokeStyle = hsl(230, 50, 45);
        ctx.lineWidth = Math.max(3, m * 0.06);
        const bw = Math.min(k.w * 0.32, 90);
        ctx.beginPath();
        ctx.moveTo(-bw / 2, -m * 0.08);
        ctx.lineTo(-bw / 2, m * 0.1);
        ctx.lineTo(bw / 2, m * 0.1);
        ctx.lineTo(bw / 2, -m * 0.08);
        ctx.stroke();
        break;
      }
      case "del": {
        keyBody(ctx, x, y, k.w, k.h, r, hsl(14, 95, 72), hsl(4, 85, 55), hsl(0, 70, 32));
        const s = m * 0.28;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(-s * 1.5, 0);
        ctx.lineTo(-s * 0.6, -s);
        ctx.lineTo(s * 1.3, -s);
        ctx.lineTo(s * 1.3, s);
        ctx.lineTo(-s * 0.6, s);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = hsl(4, 85, 50);
        ctx.lineWidth = Math.max(2.5, s * 0.28);
        ctx.beginPath();
        ctx.moveTo(-s * 0.1, -s * 0.45);
        ctx.lineTo(s * 0.8, s * 0.45);
        ctx.moveTo(s * 0.8, -s * 0.45);
        ctx.lineTo(-s * 0.1, s * 0.45);
        ctx.stroke();
        break;
      }
      case "send": {
        if (ready) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 6);
          glow(ctx, 0, 0, m * (0.9 + pulse * 0.25), "rgba(120,255,160,0.9)", 0.7);
        }
        keyBody(ctx, x, y, k.w, k.h, k.h / 2, hsl(140, 85, ready ? 62 : 55), hsl(150, 80, ready ? 42 : 36), hsl(160, 70, 22));
        const s = m * 0.3;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(-s * 1.1, -s);
        ctx.lineTo(s * 1.3, 0);
        ctx.lineTo(-s * 1.1, s);
        ctx.lineTo(-s * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "friends": {
        keyBody(ctx, x, y, k.w, k.h, r, "rgba(255,255,255,0.95)", hsl(280, 70, 88), hsl(280, 45, 45));
        const fr = Math.min(k.h * 0.26, k.w / 9);
        FRIENDS.forEach((f, i) => {
          const fx = (i - 1.5) * fr * 2.1;
          drawFriend(ctx, f, fx, Math.sin(t * 3 + i) * 2 * motion, fr, t, 0, blinkOf(t, i));
        });
        break;
      }
      case "pick": {
        const f = FRIENDS.find((x2) => x2.id === k.value) ?? FRIENDS[0];
        const sel = picking === f;
        const pulse = sel ? 1 + Math.sin((clock - pickAt) * 18) * 0.06 : 1;
        ctx.scale(pulse, pulse);
        glow(ctx, 0, 0, m * 0.62, hsl(f.hue, 100, 70, 0.55));
        circ(ctx, 0, 6, m * 0.46, "rgba(15,5,50,0.3)");
        circ(ctx, 0, 0, m * 0.46, radial(ctx, 0, 0, m * 0.46, hsl(f.hue, 90, 72), hsl(f.hue, 80, 40)));
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = Math.max(3, m * 0.025);
        ctx.beginPath();
        ctx.arc(0, 0, m * 0.46, 0, TAU);
        ctx.stroke();
        const talk = sel ? 0.5 + 0.5 * Math.abs(Math.sin(t * 14)) : 0;
        drawFriend(ctx, f, 0, -m * 0.06 + Math.sin(t * 2 + k.order) * m * 0.015 * motion, m * 0.3, t, talk, blinkOf(t, k.order * 0.9));
        ctx.font = font(m * 0.11);
        ctx.fillStyle = "rgba(20,10,60,0.4)";
        ctx.fillText(f.name, 1, m * 0.32 + 2);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(f.name, 0, m * 0.32);
        break;
      }
    }
    ctx.restore();
  }

  function drawComposer(ctx: CanvasRenderingContext2D, t: number): void {
    if (!composer) return;
    const c = composer;
    const del = keys.find((k) => k.kind === "del");
    const textEnd = (del ? del.x : c.x + c.w) - 10;
    rrFill(ctx, c.x, c.y + 4, c.w, c.h, c.h / 2, "rgba(15,5,50,0.3)");
    rrFill(ctx, c.x, c.y, c.w, c.h, c.h / 2, lin(ctx, c.y, c.y + c.h, "rgba(255,255,255,0.98)", hsl(friend.hue, 60, 92)));
    ctx.strokeStyle = hsl(friend.hue, 80, 68, 0.9);
    ctx.lineWidth = 3;
    rr(ctx, c.x + 1.5, c.y + 1.5, c.w - 3, c.h - 3, c.h / 2);
    ctx.stroke();
    const x0 = c.x + c.h * 0.4;
    const cy = c.y + c.h / 2;
    const ch = current();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (ch && kidStage === "challenge") {
      const ghosts = ghostLetters(ch.word, ch.ghost);
      const n = ch.word.length;
      const slotW = Math.min(c.h * 0.86, (textEnd - x0 - gap * (n - 1)) / n);
      const sh = c.h * 0.72;
      let sx = x0 + (textEnd - x0 - (n * slotW + (n - 1) * gap)) / 2;
      ctx.font = font(sh * 0.7);
      for (let i = 0; i < n; i++) {
        const filled = i < typed.length;
        const isCaret = i === typed.length;
        rrFill(ctx, sx, cy - sh / 2, slotW, sh, slotW * 0.25, filled ? hsl(friend.hue, 90, 88) : "rgba(30,20,80,0.06)");
        if (isCaret) {
          ctx.strokeStyle = hsl(friend.hue, 90, 55, 0.55 + 0.45 * Math.sin(t * 6));
          ctx.lineWidth = 3;
          rr(ctx, sx + 1.5, cy - sh / 2 + 1.5, slotW - 3, sh - 3, slotW * 0.22);
          ctx.stroke();
        }
        if (filled) {
          const popK = i === typed.length - 1 ? clamp((clock - typedAt) / 0.25, 0, 1) : 1;
          ctx.save();
          ctx.translate(sx + slotW / 2, cy + 2);
          const s2 = easeOutBack(popK);
          ctx.scale(s2, s2);
          ctx.fillStyle = hsl(friend.hue, 70, 28);
          ctx.fillText(typed[i], 0, 0);
          ctx.restore();
        } else if (ghosts[i]) {
          ctx.fillStyle = "rgba(40,30,90,0.22)";
          ctx.fillText(ghosts[i] ?? "", sx + slotW / 2, cy + 2);
        } else {
          ctx.fillStyle = "rgba(40,30,90,0.18)";
          ctx.fillRect(sx + slotW * 0.25, cy + sh * 0.28, slotW * 0.5, 3);
        }
        sx += slotW + gap;
      }
      return;
    }
    // Free chat: what the child has typed, scrolled to its end, and a blinking caret.
    const f = c.h * 0.5;
    ctx.font = font(f);
    ctx.textAlign = "left";
    let shown = typed;
    while (shown.length && ctx.measureText(shown).width > textEnd - x0 - 16) shown = shown.slice(1);
    ctx.fillStyle = hsl(friend.hue, 60, 24);
    ctx.fillText(shown, x0, cy + 2);
    const tw = ctx.measureText(shown).width;
    if (kidStage === "free" && Math.sin(t * 6) > -0.2) {
      ctx.fillStyle = hsl(friend.hue, 90, 55);
      ctx.fillRect(x0 + tw + 3, cy - f * 0.55, 3.5, f * 1.1);
    }
    if (!typed && kidStage === "free") {
      // A little pencil where the words will go, instead of placeholder text.
      ctx.save();
      ctx.translate(x0 + 34, cy);
      ctx.rotate(-0.6);
      rrFill(ctx, -4, -f * 0.6, 8, f * 1.0, 2, "rgba(255,190,60,0.55)");
      tri(ctx, -4, f * 0.4, 4, f * 0.4, 0, f * 0.62, "rgba(90,60,40,0.45)");
      ctx.restore();
    }
  }

  function drawPanel(ctx: CanvasRenderingContext2D): void {
    if (phase !== "chat") return;
    const g = ctx.createLinearGradient(0, panel.y, 0, panel.y + panel.h);
    g.addColorStop(0, "rgba(255,255,255,0.2)");
    g.addColorStop(1, "rgba(255,255,255,0.06)");
    if (land) {
      rrFill(ctx, panel.x - 8, panel.y - 10, panel.w + 16, panel.h + 18, 28, g);
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.lineWidth = 1.5;
      rr(ctx, panel.x - 8, panel.y - 10, panel.w + 16, panel.h + 18, 28);
      ctx.stroke();
      // Under the composer, the band next to the lock corner: the friend, listening.
      if (age === "kid" && composer) {
        const r = Math.min(40, (h - composer.y - composer.h) * 0.34);
        if (r > 14) avatar(ctx, friend, (CORNER + w * 0.46) / 2, (composer.y + composer.h + h) / 2 - 4, r, clock);
      }
    } else {
      rrFill(ctx, -2, panel.y, w + 4, h - panel.y + 40, 30, g);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(30, panel.y + 0.75);
      ctx.lineTo(w - 30, panel.y + 0.75);
      ctx.stroke();
      // The empty band between the corners: four friends peeking, for babies.
      if (age === "baby") {
        const fr = Math.min(26, (w - 2 * CORNER) / 10);
        FRIENDS.forEach((f, i) => {
          drawFriend(ctx, f, w / 2 + (i - 1.5) * fr * 2.4, h - CORNER / 2 + Math.sin(clock * 2 + i) * 3 * motion, fr, clock, 0, blinkOf(clock, i * 0.7));
        });
      }
    }
  }

  function drawPicker(ctx: CanvasRenderingContext2D, t: number): void {
    const idle = clock - lastProgress;
    for (const k of keys) {
      if (idle > 5 && !picking) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 4 + k.order);
        glow(ctx, k.x + k.w / 2, k.y + k.h / 2, k.w * 0.7, "rgba(255,240,170,0.8)", 0.25 + pulse * 0.35);
      }
      drawKey(ctx, k, t, false);
    }
  }

  return {
    resize(nw, nh) {
      const first = w === 0;
      w = nw;
      h = nh;
      bokeh = Array.from({ length: 10 }, () => ({
        x: rand(0, w),
        y: rand(0, h),
        r: rand(30, 90),
        hue: rand(-40, 60),
        speed: rand(6, 18),
        phase: rand(0, TAU),
      }));
      layout(first);
      if (first && phase === "chat" && age === "baby") {
        // Babies need no introduction, but an empty chat looks broken: a friend waves.
        later(0.5, () => {
          addFriend(FRIENDS[1], "sticker", "", "hand");
          playKind("hello");
        });
      }
    },

    frame(ctx, dt, t) {
      const paused = live.current.paused;
      if (!paused) {
        clock += dt;
        for (let i = 0; i < timers.length; i++) {
          if (timers[i].at <= clock) {
            const tm = timers.splice(i, 1)[0];
            i--;
            tm.fn();
          }
        }
        if (age === "kid" && phase === "chat" && kidStage === "free" && typed.trim() && clock > freeDeadline + 8 && composer) {
          // Typed but never pressed Send: the friend reads it anyway.
          kidFreeSend({ x: composer.x + composer.w * 0.4, y: composer.y + composer.h / 2 });
        } else if (age === "kid" && phase === "chat" && kidStage === "free" && !typed.trim() && clock > freeDeadline) {
          kidStage = "wait";
          typingThen(friend, 0.9, () => {
            ding();
            addFriend(friend, "text", "Let's play a word game!", null);
            voice("Let's play a word game!");
            later(0.3, () => addFriend(friend, "sticker", "", "star"));
            later(1.8, startChallenge);
          });
        }
      }
      for (const k of keys) {
        k.press = Math.max(0, k.press - dt * 5);
        k.wobble = Math.max(0, k.wobble - dt * 2.6);
      }
      parts.update(dt);

      const hue = phase === "chat" && age !== "baby" ? friend.hue : picking ? picking.hue : age === "baby" ? 300 : 250;
      drawBackground(ctx, t, hue);

      if (phase === "pick") {
        drawPicker(ctx, t);
      } else {
        // Measure, stack bottom-up, spring into place.
        let cursor = chat.y + chat.h - 8;
        for (let i = bubbles.length - 1; i >= 0; i--) {
          const b = bubbles[i];
          if (!b.measured) measure(ctx, b);
          b.ty = cursor - b.h;
          cursor = b.ty - 12;
          if (Number.isNaN(b.y)) b.y = b.ty;
          const [ny, nv] = spring(b.y, b.vy, b.ty, dt, 220, 22);
          b.y = ny;
          b.vy = nv;
        }
        while (bubbles.length > 2 && bubbles[0].y + bubbles[0].h < chat.y - 60) bubbles.shift();

        drawPanel(ctx);
        const newest = new Map<string, number>();
        for (const b of bubbles) if (b.side === "friend") newest.set(b.friend.id, b.id);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, chat.y - 4, land ? w * 0.47 : w, chat.h + 10);
        ctx.clip();
        for (const b of bubbles) drawBubble(ctx, b, t, newest);
        ctx.restore();

        drawComposer(ctx, t);
        const c = current();
        const ready = age === "kid" && ((kidStage === "free" && !!typed.trim()) || (!!c && typed === c.word));
        for (const k of keys) drawKey(ctx, k, t, k.kind === "send" && ready);

        const hn = paused ? null : hint();
        if (hn) {
          const k = hn.key;
          const pulse = 0.5 + 0.5 * Math.sin(t * 5);
          ctx.strokeStyle = `rgba(255,240,140,${0.55 + pulse * 0.45})`;
          ctx.lineWidth = 4 + pulse * 3;
          rr(ctx, k.x - 5, k.y - 5, k.w + 10, k.h + 10, Math.min(k.w, k.h) * 0.3);
          ctx.stroke();
          if (hn.hand) {
            const s = clamp(Math.min(k.w, k.h) * 0.9, 50, 90);
            drawPointer(ctx, k.x + k.w * 0.62, k.y + k.h * 0.55 + Math.abs(Math.sin(t * 5)) * 10 * motion, s);
          }
        }
      }

      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";
    },

    down,
  };
}

export function Messages(props: ArcadeGameProps) {
  const live = useRef<ArcadeGameProps>(props);
  useEffect(() => {
    live.current = props;
  });
  // The factory is created once per mount; the game reads the latest props
  // (paused, the callbacks) through the ref.
  const [create] = useState(() => (env: GameEnv) => createMessages(env, live));
  return (
    <div className="bns-game bns-msg">
      <style>{`.bns-msg,.bns-msg *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none;}.bns-msg{overflow:hidden;}`}</style>
      <GameCanvas create={create} />
    </div>
  );
}
