import React, { useState } from 'react';
import { Shuffle, Lock, Check } from 'lucide-react';

/**
 * Avatar creator for the in-app (off-Meta) OS, added 2026-12-14 at
 * Amber's call: "In the off meta OS, add an avatar creator."
 * Flat SVG figure matching the yard's flat style. The look persists in
 * device-local OS state (localStorage) alongside tickets/XP/bolts.
 * Earned items (Jason's shirt, Leia's cape, Snoopster's collar,
 * Amber's hoodie, the Optimizer's cloak) equip here once earned —
 * none are earnable yet, so they show locked, honestly.
 */

export type HairStyle = 'bun' | 'long' | 'short' | 'curly' | 'mohawk' | 'bald';
export type TopStyle = 'tee' | 'hoodie' | 'tank' | 'dress';
export type BottomStyle = 'pants' | 'shorts' | 'skirt';
export type Accessory = 'none' | 'cap' | 'glasses' | 'star-glasses';
export type BodyShape = 'slim' | 'regular' | 'broad';
/** Male / female / neutral designs (Amber, Dec 14 2026). */
export type AvatarDesign = 'female' | 'male' | 'neutral';
export type FacialHair = 'none' | 'beard' | 'mustache' | 'goatee';
/** Lanyards from Amber's real closet (Dec 14 2026 photo scan). */
export type Lanyard = 'none' | 'black' | 'yellow' | 'orange';
/** "Behind back" background scenes (Amber, Dec 14 2026). */
export type AvatarBackground =
  | 'gradient' | 'wood-couch' | 'closet-room' | 'wood-kitchen' | 'workshop'
  | 'waiting-room' | 'car' | 'trees' | 'teal-wall' | 'cabin-porch';

export interface AvatarLook {
  design: AvatarDesign;
  facialHair: FacialHair;
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  streakColor: string; // 'none' or a color
  topStyle: TopStyle;
  topColor: string;
  bottomStyle: BottomStyle;
  bottomColor: string;
  accessory: Accessory;
  body: BodyShape;
  /** "From your closet" piece ids (Amber's real clothing, Dec 14 2026
   *  Google Photos scan). Null = generic stock. Fitted per design. */
  closetTop: string | null;
  closetBottom: string | null;
  closetAccessory?: string | null;
  closetShoes?: string | null;
  lanyard: Lanyard;
  /** Background scene behind the avatar (creator + yard portrait). */
  background: AvatarBackground;
}

/** Default = Ambo: pink messy bun with teal streaks. */
export const DEFAULT_LOOK: AvatarLook = {
  design: 'female',
  facialHair: 'none',
  skin: '#f1c27d',
  hairStyle: 'bun',
  hairColor: '#f01457',
  streakColor: '#007d7a',
  topStyle: 'hoodie',
  topColor: '#f01457',
  bottomStyle: 'pants',
  bottomColor: '#007d7a',
  accessory: 'none',
  body: 'regular',
  closetTop: null,
  closetBottom: null,
  closetAccessory: null,
  closetShoes: null,
  lanyard: 'none',
  background: 'gradient',
};

/**
 * "From your closet" — Amber's real signature clothing, stocked Dec 14
 * 2026 from a read-only Google Photos scan of her accounts (her ask:
 * scan for unique clothing + "behind back" options). Normal clothing,
 * available to every design, cut to each design's silhouette like the
 * earnables. The AI "glance" fantasy dresses were deliberately NOT
 * stocked — unconfirmed by Amber.
 */
export interface ClosetPiece {
  id: string;
  name: string;
  slot: 'top' | 'bottom' | 'lanyard' | 'accessory' | 'shoes';
  /** Base garment shape for tops. */
  shape?: 'hoodie' | 'tank' | 'tee' | 'sweater' | 'cowl' | 'cardigan' | 'longsleeve' | 'dress';
  color: string;
  pattern?: 'floral' | 'plaid' | 'checker' | 'stripes' | 'leopard' | 'camo' | 'galaxy' | 'lace';
  label?: string;
  bottomStyle?: BottomStyle;
  /** Wearer presentation in source photo (round 2, Dec 22 2026). */
  gender?: 'female' | 'male';
}
export const CLOSET_PIECES: ClosetPiece[] = [
  { id: 'rebel-hoodie', name: 'REBEL STATE hoodie', slot: 'top', shape: 'hoodie', color: '#0f766e' },
  { id: 'pink-tank', name: 'Pink tank', slot: 'top', shape: 'tank', color: '#f472b6' },
  { id: 'green-sweater', name: 'Dark green knit sweater', slot: 'top', shape: 'sweater', color: '#14532d' },
  { id: 'blue-graphic-tee', name: 'Blue graphic tee', slot: 'top', shape: 'tee', color: '#2563eb' },
  { id: 'rust-smile-tank', name: 'Rust "Smile" tank', slot: 'top', shape: 'tank', color: '#c2410c' },
  { id: 'magenta-tee', name: 'Magenta tee', slot: 'top', shape: 'tee', color: '#c026d3' },
  { id: 'lightblue-hoodie', name: 'Light-blue hoodie', slot: 'top', shape: 'hoodie', color: '#7dd3fc' },
  { id: 'black-band-tee', name: 'Black band tee', slot: 'top', shape: 'tee', color: '#1c1917' },
  { id: 'pink-cowl', name: 'Pink cowl-neck top', slot: 'top', shape: 'cowl', color: '#ec4899' },
  { id: 'grey-cardigan', name: 'Grey cardigan', slot: 'top', shape: 'cardigan', color: '#78716c' },
  { id: 'red-hoodie', name: 'Red hoodie', slot: 'top', shape: 'hoodie', color: '#dc2626' },
  { id: 'snoopys-closet', name: "SNOOPY'S CLOSET long-sleeve", slot: 'top', shape: 'longsleeve', color: '#1c1917' },
  { id: 'geometric-leggings', name: 'Geometric leggings', slot: 'bottom', color: '#1c1917' },
  { id: 'black-lanyard', name: 'Black lanyard', slot: 'lanyard', color: '#1c1917' },
  { id: 'yellow-lanyard', name: 'Yellow lanyard', slot: 'lanyard', color: '#facc15' },
  // Dec 22 2026: Amber's finished Google Photos Wardrobe grid
  // (7 screenshots, ~/workspace/wardrobe-2026-12-22). REBEL STATE
  // hoodie, pink tank and the black graphic/band tee were already
  // stocked Dec 14, so they are not duplicated here.
  { id: 'olive-tee', name: 'Olive tee', slot: 'top', shape: 'tee', color: '#6b7c3f' },
  { id: 'hoop-earrings', name: 'Silver hoop earrings', slot: 'accessory', color: '#c0c0c0' },
  { id: 'silver-chain-necklace', name: 'Silver chain necklace', slot: 'accessory', color: '#c0c0c0' },
  { id: 'white-cami', name: 'White cami', slot: 'top', shape: 'tank', color: '#f5f5f4' },
  { id: 'black-cap', name: 'Black cap', slot: 'accessory', color: '#1c1917' },
  { id: 'aviator-sunglasses', name: 'Aviator sunglasses', slot: 'accessory', color: '#334155' },
  { id: 'black-tee', name: 'Black tee', slot: 'top', shape: 'tee', color: '#27272a' },
  { id: 'blue-plaid-shirt', name: 'Blue plaid shirt', slot: 'top', shape: 'longsleeve', color: '#2563eb', pattern: 'plaid' },
  { id: 'grey-outdoor-tee', name: 'Grey "Outdoor Life" tee', slot: 'top', shape: 'tee', color: '#78716c', label: 'OUTDOOR' },
  { id: 'navy-jumpsuit', name: 'Navy jumpsuit', slot: 'top', shape: 'dress', color: '#1e3a5f' },
  { id: 'white-sunglasses', name: 'White sunglasses', slot: 'accessory', color: '#f5f5f4' },
  { id: 'pink-camo-pants', name: 'Pink camo pants', slot: 'bottom', color: '#ec4899', pattern: 'camo', bottomStyle: 'pants' },
  { id: 'red-pattern-top', name: 'Red patterned top', slot: 'top', shape: 'tee', color: '#e11d48', pattern: 'floral' },
  { id: 'olive-leopard-sweater', name: 'Olive leopard-shoulder sweater', slot: 'top', shape: 'sweater', color: '#6b7c3f', pattern: 'leopard' },
  { id: 'leopard-flipflops', name: 'Leopard flip-flops', slot: 'shoes', color: '#b45309', pattern: 'leopard' },
  { id: 'orange-floral-shorts', name: 'Orange floral shorts', slot: 'bottom', color: '#fda4af', pattern: 'floral', bottomStyle: 'shorts' },
  { id: 'cream-floral-blouse', name: 'Cream floral blouse', slot: 'top', shape: 'longsleeve', color: '#fef3c7', pattern: 'floral' },
  { id: 'orange-vneck-tee', name: 'Orange V-neck tee', slot: 'top', shape: 'tee', color: '#f97316' },
  { id: 'black-plaid-cardigan', name: 'Black cardigan + plaid scarf', slot: 'top', shape: 'cardigan', color: '#1c1917', pattern: 'plaid' },
  { id: 'black-tie-belt', name: 'Black tie belt', slot: 'accessory', color: '#1c1917' },
  { id: 'multicolor-floral-shorts', name: 'Multicolor floral shorts', slot: 'bottom', color: '#f9a8d4', pattern: 'floral', bottomStyle: 'shorts' },
  { id: 'grey-bow-mesh-top', name: 'Grey bow mesh top', slot: 'top', shape: 'longsleeve', color: '#9ca3af', pattern: 'lace' },
  { id: 'floral-puff-top', name: 'Floral puff-sleeve top', slot: 'top', shape: 'tee', color: '#fb7185', pattern: 'floral' },
  { id: 'floral-flutter-top', name: 'Floral flutter top', slot: 'top', shape: 'tank', color: '#f472b6', pattern: 'floral' },
  { id: 'olive-sleeveless-top', name: 'Olive sleeveless top', slot: 'top', shape: 'tank', color: '#6b7c3f' },
  { id: 'black-platform-heels', name: 'Black platform heels', slot: 'shoes', color: '#1c1917' },
  { id: 'gold-pendant-necklace', name: 'Gold pendant necklace', slot: 'accessory', color: '#d4af37' },
  { id: 'medium-jeans', name: 'Medium-wash jeans', slot: 'bottom', color: '#3b6ea5', bottomStyle: 'pants' },
  { id: 'round-gold-sunglasses', name: 'Round gold sunglasses', slot: 'accessory', color: '#365314' },
  { id: 'leopard-tank', name: 'Leopard tank', slot: 'top', shape: 'tank', color: '#d6a35c', pattern: 'leopard' },
  { id: 'checkerboard-tank', name: 'Checkerboard tank', slot: 'top', shape: 'tank', color: '#f5f5f4', pattern: 'checker' },
  { id: 'orange-lanyard', name: 'Orange lanyard', slot: 'lanyard', color: '#f97316' },
  { id: 'grey-backpack', name: 'Grey backpack', slot: 'accessory', color: '#57534e' },
  { id: 'white-strapless-dress', name: 'White strapless dress', slot: 'top', shape: 'dress', color: '#f5f5f4' },
  { id: 'brown-slouch-boots', name: 'Brown slouch boots', slot: 'shoes', color: '#92400e' },
  { id: 'silver-teardrop-necklace', name: 'Silver teardrop necklace', slot: 'accessory', color: '#c0c0c0' },
  { id: 'orange-floral-bell-top', name: 'Orange floral bell-sleeve top', slot: 'top', shape: 'longsleeve', color: '#fb923c', pattern: 'floral' },
  { id: 'brown-belt', name: 'Brown belt', slot: 'accessory', color: '#92400e' },
  { id: 'black-floral-cami', name: 'Black floral cami', slot: 'top', shape: 'tank', color: '#1c1917', pattern: 'floral' },
  { id: 'white-floral-cami', name: 'White floral cami', slot: 'top', shape: 'tank', color: '#fff7ed', pattern: 'floral' },
  { id: 'braided-belt', name: 'Braided brown belt', slot: 'accessory', color: '#78350f' },
  { id: 'key-necklace', name: 'Key pendant necklace', slot: 'accessory', color: '#d4af37' },
  { id: 'clear-crossbody-bag', name: 'Clear crossbody bag', slot: 'accessory', color: '#e7e5e4' },
  { id: 'leopard-blouse', name: 'Leopard blouse', slot: 'top', shape: 'longsleeve', color: '#e7d7bd', pattern: 'leopard' },
  { id: 'black-longsleeve', name: 'Black long-sleeve', slot: 'top', shape: 'longsleeve', color: '#1c1917' },
  { id: 'peach-tee', name: 'Peach tee', slot: 'top', shape: 'tee', color: '#fdba9b' },
  { id: 'black-lace-yoke-top', name: 'Black lace-yoke top', slot: 'top', shape: 'tee', color: '#27272a', pattern: 'lace' },
  { id: 'teal-vneck-sweater', name: 'Teal V-neck sweater', slot: 'top', shape: 'sweater', color: '#2f6f6a' },
  { id: 'orange-floral-blouse', name: 'Orange floral blouse', slot: 'top', shape: 'longsleeve', color: '#f59e0b', pattern: 'floral' },
  { id: 'black-ribbed-vneck', name: 'Black ribbed V-neck', slot: 'top', shape: 'sweater', color: '#1c1917' },
  { id: 'blue-vneck-longsleeve', name: 'Blue V-neck long-sleeve', slot: 'top', shape: 'longsleeve', color: '#3b6ea5' },
  { id: 'pink-green-stripe-sweater', name: 'Pink/green stripe sweater', slot: 'top', shape: 'sweater', color: '#ec4899', pattern: 'stripes' },
  { id: 'grey-moto-jacket', name: 'Grey moto jacket', slot: 'top', shape: 'longsleeve', color: '#57534e' },
  { id: 'dark-jeans', name: 'Dark-wash jeans', slot: 'bottom', color: '#1e40af', bottomStyle: 'pants' },
  { id: 'light-jeans', name: 'Light-wash jeans', slot: 'bottom', color: '#93c5fd', bottomStyle: 'pants' },
  { id: 'grey-glasses', name: 'Grey glasses', slot: 'accessory', color: '#9ca3af' },
  { id: 'galaxy-leggings', name: 'Galaxy leggings', slot: 'bottom', color: '#172554', pattern: 'galaxy', bottomStyle: 'pants' },
  { id: 'green-tiedye-hoodie', name: 'Green tie-dye hoodie', slot: 'top', shape: 'hoodie', color: '#3f6212', pattern: 'camo' },
  { id: 'santa-jacket', name: 'Santa jacket', slot: 'top', shape: 'longsleeve', color: '#dc2626', label: 'SANTA' },
  { id: 'white-lace-skirt', name: 'White lace skirt', slot: 'bottom', color: '#f5f5f4', pattern: 'lace', bottomStyle: 'skirt' },
  { id: 'tan-heeled-boots', name: 'Tan heeled boots', slot: 'shoes', color: '#b45309' },
  { id: 'teal-cami', name: 'Teal cami', slot: 'top', shape: 'tank', color: '#0891b2' },
  { id: 'queen-hoodie', name: 'QUEEN hoodie', slot: 'top', shape: 'hoodie', color: '#1c1917', label: 'QUEEN' },
  { id: 'white-sneakers', name: 'White sneakers', slot: 'shoes', color: '#f5f5f4' },
  { id: 'black-maxi-dress', name: 'Black maxi dress', slot: 'top', shape: 'dress', color: '#1c1917', pattern: 'floral' },
  { id: 'navy-halter-dress', name: 'Navy halter dress', slot: 'top', shape: 'dress', color: '#1e3a5f' },
  { id: 'green-lace-dress', name: 'Green lace dress', slot: 'top', shape: 'dress', color: '#059669', pattern: 'lace' },
  { id: 'silver-knot-necklace', name: 'Silver knot necklace', slot: 'accessory', color: '#c0c0c0' },
  { id: 'navy-87-tank', name: 'Navy "87" tank', slot: 'top', shape: 'tank', color: '#1e3a5f', label: '87' },
  { id: 'cream-hobo-bag', name: 'Cream hobo bag', slot: 'accessory', color: '#fef3c7' },
  { id: 'bad-habits-hoodie', name: 'BAD HABITS flame hoodie', slot: 'top', shape: 'hoodie', color: '#44403c', label: 'BAD HABITS' },
  { id: 'gold-layered-necklace', name: 'Gold layered necklace', slot: 'accessory', color: '#d4af37' },
  { id: 'teal-jumpsuit', name: 'Teal jumpsuit', slot: 'top', shape: 'dress', color: '#2f6f6a' },
  { id: 'brown-aviator-sunglasses', name: 'Brown aviator sunglasses', slot: 'accessory', color: '#78350f' },
  { id: 'round-dark-sunglasses', name: 'Round dark sunglasses', slot: 'accessory', color: '#1c1917' },
  { id: 'cross-necklace', name: 'Cross necklace', slot: 'accessory', color: '#c0c0c0' },
  { id: 'black-leggings', name: 'Black leggings', slot: 'bottom', color: '#1c1917', bottomStyle: 'pants' },
  { id: 'black-cord-necklace', name: 'Black cord necklace', slot: 'accessory', color: '#1c1917' },
  { id: 'heart-pendant-necklace', name: 'Heart pendant necklace', slot: 'accessory', color: '#c0c0c0' },
  { id: 'rectangular-sunglasses', name: 'Rectangular sunglasses', slot: 'accessory', color: '#334155' },
  // Dec 22 2026 round 2: long 'Isolate all article of clothing'
  // collage screenshot — new distinct pieces only, gender-tagged.
  { id: 'white-keyhole-blouse', name: 'White keyhole blouse', slot: 'top', shape: 'longsleeve', color: '#f5f5f4', gender: 'female' },
  { id: 'red-strapless-gown', name: 'Red strapless gown', slot: 'top', shape: 'dress', color: '#dc2626', gender: 'female' },
  { id: 'black-formal-dress', name: 'Black formal dress', slot: 'top', shape: 'dress', color: '#1c1917', gender: 'female' },
  { id: 'tie-dye-tee', name: 'Tie-dye tee', slot: 'top', shape: 'tee', color: '#eab308', pattern: 'camo', gender: 'female' },
  { id: 'white-tee-women', name: 'White tee (women)', slot: 'top', shape: 'tee', color: '#f5f5f4', gender: 'female' },
  { id: 'turquoise-shorts', name: 'Turquoise shorts', slot: 'bottom', color: '#22d3ee', bottomStyle: 'shorts', gender: 'female' },
  { id: 'burgundy-tee', name: 'Burgundy tee', slot: 'top', shape: 'tee', color: '#7f1d1d', gender: 'female' },
  { id: 'black-skirt', name: 'Black skirt', slot: 'bottom', color: '#1c1917', bottomStyle: 'skirt', gender: 'female' },
  { id: 'navy-graphic-dress', name: 'Navy graphic dress', slot: 'top', shape: 'dress', color: '#1e3a5f', pattern: 'floral', gender: 'female' },
  { id: 'yellow-tee', name: 'Yellow tee', slot: 'top', shape: 'tee', color: '#facc15', gender: 'female' },
  { id: 'acdc-tee', name: 'AC/DC tee', slot: 'top', shape: 'tee', color: '#44403c', label: 'AC/DC', gender: 'female' },
  { id: 'green-keyhole-top', name: 'Green keyhole ribbed top', slot: 'top', shape: 'longsleeve', color: '#3f6212', gender: 'female' },
  { id: 'light-pink-tee', name: 'Light pink tee', slot: 'top', shape: 'tee', color: '#f9a8d4', gender: 'female' },
  { id: 'red-pattern-tank', name: 'Red patterned tank', slot: 'top', shape: 'tank', color: '#e11d48', pattern: 'floral', gender: 'female' },
  { id: 'coral-tee', name: 'Coral tee', slot: 'top', shape: 'tee', color: '#fb7185', gender: 'female' },
  { id: 'navy-vneck-tee', name: 'Navy V-neck tee', slot: 'top', shape: 'tee', color: '#172554', gender: 'female' },
  { id: 'slate-blue-tee', name: 'Slate blue tee', slot: 'top', shape: 'tee', color: '#475569', gender: 'female' },
  { id: 'grey-cowl-top', name: 'Grey cowl top', slot: 'top', shape: 'cowl', color: '#9ca3af', gender: 'female' },
  { id: 'pastel-tiedye-tee', name: 'Pastel tie-dye tee', slot: 'top', shape: 'tee', color: '#a5f3fc', pattern: 'camo', gender: 'female' },
  { id: 'white-button-shirt-women', name: 'White button shirt (women)', slot: 'top', shape: 'longsleeve', color: '#f5f5f4', gender: 'female' },
  { id: 'neon-yellow-tee', name: 'Neon yellow tee', slot: 'top', shape: 'tee', color: '#d9f99d', gender: 'female' },
  { id: 'teal-mirror-dress', name: 'Teal dress', slot: 'top', shape: 'dress', color: '#0e7490', gender: 'female' },
  { id: 'multicolor-floral-dress', name: 'Multicolor floral dress', slot: 'top', shape: 'dress', color: '#f59e0b', pattern: 'floral', gender: 'female' },
  { id: 'hot-pink-graphic-tee', name: 'Hot pink graphic tee', slot: 'top', shape: 'tee', color: '#ec4899', gender: 'female' },
  { id: 'grey-tee-women', name: 'Grey tee (women)', slot: 'top', shape: 'tee', color: '#9ca3af', gender: 'female' },
  { id: 'wedding-gown', name: 'White wedding gown', slot: 'top', shape: 'dress', color: '#ffffff', pattern: 'lace', gender: 'female' },
  { id: 'white-tulle-skirt', name: 'White tulle skirt', slot: 'bottom', color: '#f5f5f4', pattern: 'lace', bottomStyle: 'skirt', gender: 'female' },
  { id: 'cream-ruffle-gown', name: 'Cream ruffle gown', slot: 'top', shape: 'dress', color: '#fef3c7', pattern: 'lace', gender: 'female' },
  { id: 'emerald-gown', name: 'Emerald gown', slot: 'top', shape: 'dress', color: '#065f46', gender: 'female' },
  { id: 'navy-formal-gown', name: 'Navy formal gown', slot: 'top', shape: 'dress', color: '#1e3a8a', gender: 'female' },
  { id: 'blue-sequin-top', name: 'Blue sequin top', slot: 'top', shape: 'tee', color: '#1d4ed8', pattern: 'galaxy', gender: 'female' },
  { id: 'silver-fringe-gown', name: 'Silver fringe gown', slot: 'top', shape: 'dress', color: '#d6d3d1', pattern: 'lace', gender: 'female' },
  { id: 'red-feather-costume', name: 'Red feather costume top', slot: 'top', shape: 'tank', color: '#dc2626', pattern: 'floral', gender: 'female' },
  { id: 'grey-wing-gown', name: 'Grey wing costume gown', slot: 'top', shape: 'dress', color: '#a8a29e', pattern: 'lace', gender: 'female' },
  { id: 'dark-green-gown', name: 'Dark green off-shoulder gown', slot: 'top', shape: 'dress', color: '#14532d', gender: 'female' },
  { id: 'white-angel-gown', name: 'White angel costume gown', slot: 'top', shape: 'dress', color: '#ffffff', pattern: 'lace', gender: 'female' },
  { id: 'royal-blue-dress', name: 'Royal blue dress', slot: 'top', shape: 'dress', color: '#2563eb', gender: 'female' },
  { id: 'black-zip-jacket-women', name: 'Black zip jacket (women)', slot: 'top', shape: 'longsleeve', color: '#1c1917', gender: 'female' },
  { id: 'light-blue-zip-jacket', name: 'Light blue zip jacket', slot: 'top', shape: 'longsleeve', color: '#93c5fd', gender: 'female' },
  { id: 'light-blue-tee-men', name: 'Light blue tee (men)', slot: 'top', shape: 'tee', color: '#7dd3fc', gender: 'male' },
  { id: 'khaki-shorts-men', name: 'Khaki shorts (men)', slot: 'bottom', color: '#d6c48f', bottomStyle: 'shorts', gender: 'male' },
  { id: 'blue-tee-men', name: 'Blue tee (men)', slot: 'top', shape: 'tee', color: '#2563eb', gender: 'male' },
  { id: 'white-shirt-suspenders-men', name: 'White shirt + suspenders (men)', slot: 'top', shape: 'longsleeve', color: '#f5f5f4', pattern: 'stripes', gender: 'male' },
  { id: 'khaki-pants-men', name: 'Khaki pants (men)', slot: 'bottom', color: '#c2b280', bottomStyle: 'pants', gender: 'male' },
  { id: 'red-polo-men', name: 'Red polo (men)', slot: 'top', shape: 'tee', color: '#dc2626', gender: 'male' },
  { id: 'black-backpack-men', name: 'Black backpack (men)', slot: 'accessory', color: '#1c1917', gender: 'male' },
  { id: 'red-pattern-shirt-men', name: 'Red patterned shirt (men)', slot: 'top', shape: 'longsleeve', color: '#b91c1c', pattern: 'floral', gender: 'male' },
  { id: 'white-pants-men', name: 'White pants (men)', slot: 'bottom', color: '#f5f5f4', bottomStyle: 'pants', gender: 'male' },
  { id: 'multicolor-graphic-tee-men', name: 'Multicolor graphic tee (men)', slot: 'top', shape: 'tee', color: '#38bdf8', pattern: 'floral', gender: 'male' },
  { id: 'blue-shorts-men', name: 'Blue shorts (men)', slot: 'bottom', color: '#1d4ed8', bottomStyle: 'shorts', gender: 'male' },
  { id: 'red-graphic-tee-men', name: 'Red graphic tee (men)', slot: 'top', shape: 'tee', color: '#dc2626', gender: 'male' },
  { id: 'teal-button-shirt-men', name: 'Teal button shirt (men)', slot: 'top', shape: 'longsleeve', color: '#14b8a6', gender: 'male' },
  { id: 'dark-dress-pants-men', name: 'Dark dress pants (men)', slot: 'bottom', color: '#292524', bottomStyle: 'pants', gender: 'male' },
  { id: 'black-suit-men', name: 'Black suit (men)', slot: 'top', shape: 'longsleeve', color: '#1c1917', gender: 'male' },
  { id: 'pink-button-shirt-men', name: 'Pink button shirt (men)', slot: 'top', shape: 'longsleeve', color: '#f9a8d4', gender: 'male' },
  { id: 'black-tuxedo-men', name: 'Black tuxedo (men)', slot: 'top', shape: 'longsleeve', color: '#111827', gender: 'male' },
  { id: 'black-track-jacket-men', name: 'Black track jacket (men)', slot: 'top', shape: 'longsleeve', color: '#1c1917', pattern: 'stripes', gender: 'male' },
  // Dec 22 2026 round 3: jbsboutiquems 'isolate clothing' mining
  // (30 results) + 'clothing' search standouts — new distinct
  // garments only; BAD HABITS / REBEL STATE / pink tank already
  // stocked, screenshots/illustrations/graphics skipped.
  { id: 'mustard-corduroy-jacket', name: 'Mustard corduroy hooded jacket', slot: 'top', shape: 'hoodie', color: '#b45309', gender: 'female' },
  { id: 'black-scarf', name: 'Black scarf', slot: 'accessory', color: '#1c1917', gender: 'female' },
  { id: 'grey-knit-beanie', name: 'Grey knit beanie', slot: 'accessory', color: '#9ca3af', gender: 'female' },
  { id: 'beige-checker-top', name: 'Beige checkerboard top', slot: 'top', shape: 'tee', color: '#d6c48f', pattern: 'checker', gender: 'female' },
  { id: 'beige-checker-shorts', name: 'Beige checkerboard shorts', slot: 'bottom', color: '#d6c48f', pattern: 'checker', bottomStyle: 'shorts', gender: 'female' },
  { id: 'ambers-closet-longsleeve', name: "AMBER'S CLOSET long-sleeve", slot: 'top', shape: 'longsleeve', color: '#292524', gender: 'female' },
  { id: 'black-spaghetti-jumpsuit', name: 'Black spaghetti-strap jumpsuit', slot: 'top', shape: 'dress', color: '#1c1917', gender: 'female' },
  { id: 'white-chunky-sweater', name: 'White chunky-knit sweater', slot: 'top', shape: 'sweater', color: '#f5f5f4', gender: 'female' },
  { id: 'grey-white-colorblock-top', name: 'Grey/white color-block top', slot: 'top', shape: 'tee', color: '#9ca3af', pattern: 'stripes', gender: 'female' },
  { id: 'black-pants-women', name: 'Black pants (women)', slot: 'bottom', color: '#1c1917', bottomStyle: 'pants', gender: 'female' },
  { id: 'plaid-fringed-shawl', name: 'White/black plaid fringed shawl', slot: 'accessory', color: '#f5f5f4', pattern: 'plaid', gender: 'female' },
  { id: 'still-hood-tank', name: 'Rust "Still Hood" tank', slot: 'top', shape: 'tank', color: '#c2410c', label: 'Still Hood', gender: 'female' },
  { id: 'love-waistband-shorts', name: 'Black teddy/star "LOVE" shorts', slot: 'bottom', color: '#1c1917', pattern: 'galaxy', bottomStyle: 'shorts', gender: 'female' },
  { id: 'rebel-stage-hoodie', name: 'REBEL STAGE hoodie', slot: 'top', shape: 'hoodie', color: '#16a34a', label: 'REBEL STAGE', gender: 'female' },
  { id: 'white-eyelet-top', name: 'White eyelet/lace top', slot: 'top', shape: 'tee', color: '#ffffff', pattern: 'lace', gender: 'female' },
  { id: 'royal-blue-tee', name: 'Royal-blue tee', slot: 'top', shape: 'tee', color: '#1d4ed8', gender: 'female' },
  { id: 'blue-tank', name: 'Blue tank top', slot: 'top', shape: 'tank', color: '#2563eb', gender: 'female' },
  { id: 'grey-graphic-tee', name: 'Grey graphic tee', slot: 'top', shape: 'tee', color: '#78716c', gender: 'female' },
  // Dec 22 2026 round 4: Amber's phone Google Photos search
  // screenshots — Wardrobe Tops grid (Jason's), 'Isolate clothing'
  // grid, 'Clothing' search grids. New distinct garments only;
  // duplicates/children/face-only/underwear skipped (catalog-round4).
  { id: 'blue-sweatshirt-men', name: 'Blue sweatshirt (men)', slot: 'top', shape: 'sweater', color: '#2563eb', gender: 'male' },
  { id: 'feral-grandmas-tee-men', name: 'FERAL GRANDMAS SOCIAL CLUB tee (men)', slot: 'top', shape: 'tee', color: '#1c1917', label: 'FERAL GRANDMAS', gender: 'male' },
  { id: 'satchel-richards-tee-men', name: 'Sunset "Satchel of Richards" tee (men)', slot: 'top', shape: 'tee', color: '#292524', pattern: 'stripes', label: 'SATCHEL', gender: 'male' },
  { id: 'laughing-skeleton-tee-men', name: '"We both started laughing" skeleton tee (men)', slot: 'top', shape: 'tee', color: '#1c1917', label: 'LAUGHING', gender: 'male' },
  { id: 'black-sleeve-text-hoodie-men', name: 'Black sleeve-text hoodie (men)', slot: 'top', shape: 'hoodie', color: '#1c1917', gender: 'male' },
  { id: 'teal-striped-crop-top', name: 'Teal striped crop top', slot: 'top', shape: 'tee', color: '#2dd4bf', pattern: 'stripes', gender: 'female' },
  { id: 'orange-grey-stripe-top', name: 'Orange/grey striped top', slot: 'top', shape: 'tee', color: '#f97316', pattern: 'stripes', gender: 'female' },
  { id: 'pink-patterned-scoop-top', name: 'Pink patterned scoop top', slot: 'top', shape: 'tee', color: '#f9a8d4', pattern: 'floral', gender: 'female' },
  { id: 'cream-crochet-sweater', name: 'Cream crochet sweater', slot: 'top', shape: 'sweater', color: '#fef3c7', pattern: 'lace', gender: 'female' },
  { id: 'purple-graphic-tee', name: 'Purple graphic tee', slot: 'top', shape: 'tee', color: '#7e22ce', gender: 'female' },
  { id: 'denim-shirt-women', name: 'Denim shirt (women)', slot: 'top', shape: 'longsleeve', color: '#3b6ea5', gender: 'female' },
  { id: 'black-tank-women', name: 'Black tank (women)', slot: 'top', shape: 'tank', color: '#1c1917', gender: 'female' },
  { id: 'pink-bikini-top', name: 'Pink bikini top', slot: 'top', shape: 'tank', color: '#ec4899', gender: 'female' },
  { id: 'teal-scoop-top', name: 'Teal scoop top', slot: 'top', shape: 'tee', color: '#0d9488', gender: 'female' },
  { id: 'teal-white-plaid-shirt', name: 'Teal/white plaid shirt', slot: 'top', shape: 'longsleeve', color: '#5eead4', pattern: 'plaid', gender: 'female' },
  { id: 'pink-camo-cap', name: 'Pink camo cap', slot: 'accessory', color: '#ec4899', pattern: 'camo', gender: 'female' },
  { id: 'red-graduation-gown', name: 'Red graduation gown', slot: 'top', shape: 'dress', color: '#dc2626', gender: 'female' },
  { id: 'red-graduation-cap', name: 'Red graduation cap', slot: 'accessory', color: '#dc2626', gender: 'female' },
  { id: 'white-offshoulder-laceup-top', name: 'White off-shoulder lace-up top', slot: 'top', shape: 'tee', color: '#ffffff', pattern: 'lace', gender: 'female' },
  { id: 'pink-offshoulder-top', name: 'Pink off-shoulder top', slot: 'top', shape: 'tee', color: '#f472b6', gender: 'female' },
  { id: 'argyle-vest-tee', name: 'Grey tee, green argyle vest print', slot: 'top', shape: 'tee', color: '#9ca3af', pattern: 'plaid', gender: 'female' },
  { id: 'bright-blue-shirt-tie-men', name: 'Bright blue dress shirt + striped tie (men)', slot: 'top', shape: 'longsleeve', color: '#0284c7', pattern: 'stripes', gender: 'male' },
  { id: 'sons-of-anarchy-tank', name: 'Sons of Anarchy tank', slot: 'top', shape: 'tank', color: '#1c1917', label: 'SOA', gender: 'female' },
  { id: 'grey-crop-top', name: 'Grey crop top', slot: 'top', shape: 'tank', color: '#9ca3af', gender: 'female' },
  { id: 'no-hole-too-deep-tee', name: '"No hole too deep" pink tee', slot: 'top', shape: 'tee', color: '#f472b6', label: 'TOO DEEP', gender: 'female' },
  { id: 'black-text-tank', name: 'Black tank, white text', slot: 'top', shape: 'tank', color: '#111827', gender: 'female' },
  { id: 'green-graphic-tee-women', name: 'Green graphic tee (women)', slot: 'top', shape: 'tee', color: '#16a34a', gender: 'female' },
  // Round 4b (Amber: "Mine all photos"): 2015 personal/wedding
  // batch — wedding dress/groom shirt already stocked (round 2 /
  // round 4), guest duplicates skipped; distinct pieces only.
  { id: 'pink-hoodie-women', name: 'Pink hoodie (women)', slot: 'top', shape: 'hoodie', color: '#ec4899', gender: 'female' },
  { id: 'green-striped-sweater', name: 'Green striped sweater', slot: 'top', shape: 'sweater', color: '#15803d', pattern: 'stripes', gender: 'female' },
  { id: 'navy-scrubs-top', name: 'Navy scrubs top', slot: 'top', shape: 'tee', color: '#1e3a5f', gender: 'female' },
  { id: 'navy-white-stripe-tee', name: 'Navy/white striped tee', slot: 'top', shape: 'tee', color: '#1e3a5f', pattern: 'stripes', gender: 'female' },
  { id: 'sequin-mask', name: 'Sequin face mask', slot: 'accessory', color: '#c0c0c0', pattern: 'galaxy', gender: 'female' },
  { id: 'orange-button-shirt-men', name: 'Orange button shirt (men)', slot: 'top', shape: 'longsleeve', color: '#f97316', gender: 'male' },
  { id: 'striped-polo-men', name: 'Blue/black striped polo (men)', slot: 'top', shape: 'tee', color: '#0284c7', pattern: 'stripes', gender: 'male' },
];
export const closetPiece = (id: string | null | undefined): ClosetPiece | undefined =>
  CLOSET_PIECES.find((p) => p.id === id);

/** Background scenes from the same scan — flat scenes, not photos. */
export const BACKGROUNDS: { id: AvatarBackground; name: string }[] = [
  { id: 'gradient', name: 'Life OS pink/teal' },
  { id: 'wood-couch', name: 'Wood wall + couch' },
  { id: 'closet-room', name: 'Closet room' },
  { id: 'wood-kitchen', name: 'Wood-panel kitchen' },
  { id: 'workshop', name: 'Workshop shelves' },
  { id: 'waiting-room', name: 'Waiting room' },
  { id: 'car', name: 'Car interior' },
  { id: 'trees', name: 'Green trees' },
  { id: 'teal-wall', name: 'Teal wall' },
  { id: 'cabin-porch', name: 'Cabin porch lights' },
];

export const EARNED_ITEMS: { id: string; name: string; hint: string; mark: string }[] = [
  { id: 'jasons-shirt', name: "Jason's shirt", hint: 'Earned from JB', mark: '?' },
  { id: 'leias-cape', name: "Leia's cape", hint: 'Earned from Leia', mark: '☾' },
  { id: 'snoopsters-collar', name: "Snoopster's collar", hint: 'Earned from Snoopster', mark: '!' },
  { id: 'ambers-hoodie', name: "Amber's hoodie", hint: 'Earned from Ambo', mark: '*' },
  { id: 'optimizers-cloak', name: "The Optimizer's cloak", hint: 'All-Time leader, Dec 31', mark: '🧥' },
];

const SKINS = ['#ffe0bd', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
const HAIR_COLORS = ['#f01457', '#007d7a', '#60d0f8', '#1c1917', '#6b4423', '#e7c873', '#a855f7', '#dc2626', '#f5f5f4'];
const CLOTH_COLORS = ['#f01457', '#007d7a', '#60d0f8', '#1c1917', '#f5f5f4', '#dc2626', '#6d28d9', '#f59e0b', '#16a34a', '#78716c'];

const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

export function randomLook(design: AvatarDesign = 'female'): AvatarLook {
  const hairPool = design === 'female'
    ? (['bun', 'long', 'curly', 'short', 'mohawk'] as const)
    : design === 'male'
      ? (['short', 'curly', 'mohawk', 'bald'] as const)
      : (['bun', 'long', 'short', 'curly', 'mohawk', 'bald'] as const);
  return {
    design,
    facialHair: design === 'female' ? 'none' : pick(['none', 'none', 'beard', 'mustache', 'goatee'] as const),
    skin: pick(SKINS),
    hairStyle: pick(hairPool),
    hairColor: pick(HAIR_COLORS),
    streakColor: pick(['none', ...HAIR_COLORS]),
    topStyle: design === 'male' ? pick(['tee', 'hoodie', 'tank'] as const) : pick(['tee', 'hoodie', 'tank', 'dress'] as const),
    topColor: pick(CLOTH_COLORS),
    bottomStyle: design === 'male' ? pick(['pants', 'shorts'] as const) : pick(['pants', 'shorts', 'skirt'] as const),
    bottomColor: pick(CLOTH_COLORS),
    accessory: pick(['none', 'cap', 'glasses', 'star-glasses'] as const),
    body: pick(['slim', 'regular', 'broad'] as const),
    closetTop: null,
    closetBottom: null,
    closetAccessory: null,
    closetShoes: null,
    lanyard: 'none',
    background: 'gradient',
  };
}

/** Sensible defaults when switching design; colors/skin/accessory kept.
 *  Every outfit and hair style stays available to every design. */
export function designDefaults(design: AvatarDesign): Partial<AvatarLook> {
  if (design === 'male') return { design, hairStyle: 'short', topStyle: 'tee', bottomStyle: 'pants' };
  if (design === 'female') return { design, hairStyle: 'bun', topStyle: 'hoodie', bottomStyle: 'pants', facialHair: 'none' };
  return { design, hairStyle: 'curly', topStyle: 'tee', bottomStyle: 'pants' };
}

/**
 * Earnables are received in the user's own avatar design (Amber, Dec 14
 * 2026: "Make the earnables received the same as users avatar"). Every
 * earned item is cut to the wearer's silhouette — shoulder width, waist
 * taper, hip width, neck — and re-fits automatically if the design
 * changes while worn. Fit metrics per design, scaled by body shape:
 */
export interface ItemFit {
  neckW: number;      // half-width of the neck the collar/hood sits on
  collarH: number;    // collar band height
  sleeveW: number;    // sleeve width at the shoulder
  hoodW: number;      // half-width of a hood opening
  hoodDrop: number;   // how deep the hood scoops
  capeFlare: number;  // extra drape width at the cape hem
  cloakFlare: number; // extra drape width at the cloak hem
  emblem: number;     // chest emblem scale
}
export const ITEM_FIT: Record<AvatarDesign, ItemFit> = {
  female:  { neckW: 8,  collarH: 5, sleeveW: 8,  hoodW: 12, hoodDrop: 9,  capeFlare: 14, cloakFlare: 16, emblem: 0.9 },
  male:    { neckW: 10, collarH: 7, sleeveW: 11, hoodW: 15, hoodDrop: 6,  capeFlare: 8,  cloakFlare: 10, emblem: 1.1 },
  neutral: { neckW: 9,  collarH: 6, sleeveW: 9.5, hoodW: 13.5, hoodDrop: 7.5, capeFlare: 11, cloakFlare: 13, emblem: 1 },
};

/**
 * Flat "behind back" background scene (Amber, Dec 14 2026) — simple
 * SVG scenes from her real spaces, not photos. Fills its container;
 * the avatar figure draws over it.
 */
export const AvatarBackdrop: React.FC<{ background?: AvatarBackground; className?: string }> = ({ background = 'gradient', className }) => {
  const planks = (base: string, line: string) => (
    <>
      <rect width="120" height="170" fill={base} />
      {[15, 30, 45, 60, 75, 90, 105].map((x) => <line key={x} x1={x} y1={0} x2={x} y2={170} stroke={line} strokeWidth={1.6} />)}
    </>
  );
  return (
    <svg viewBox="0 0 120 170" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      {background === 'gradient' && (
        <>
          <defs><linearGradient id="os-bg-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fdf6ec" /><stop offset="70%" stopColor="#fde7f0" /><stop offset="100%" stopColor="#d9f2f1" />
          </linearGradient></defs>
          <rect width="120" height="170" fill="url(#os-bg-grad)" />
          <text x={8} y={34} fontSize={26} fontWeight="900" fill="#f01457" opacity={0.35}>*</text>
          <text x={92} y={58} fontSize={22} fontWeight="900" fill="#007d7a" opacity={0.35}>*</text>
        </>
      )}
      {background === 'wood-couch' && (
        <>
          {planks('#8a5a33', '#6f4525')}
          <rect y={118} width="120" height="52" fill="#5b3a22" />
          <rect x={4} y={104} width={112} height={30} rx={9} fill="#7c4a2d" />
          <rect x={4} y={128} width={112} height={26} rx={7} fill="#6b3f24" />
          <line x1={60} y1={106} x2={60} y2={152} stroke="#59331c" strokeWidth={2.5} />
        </>
      )}
      {background === 'closet-room' && (
        <>
          <rect width="120" height="170" fill="#f3e8d8" />
          <rect y={150} width="120" height="20" fill="#cbb491" />
          {[0, 88].map((x) => (
            <g key={x}>
              <rect x={x + 2} y={18} width={30} height={132} fill="#e7d7bd" />
              <line x1={x + 4} y1={30} x2={x + 30} y2={30} stroke="#78716c" strokeWidth={2.5} />
              {['#f01457', '#007d7a', '#1c1917', '#f59e0b', '#2563eb'].map((c, i) => (
                <path key={c} d={`M${x + 6 + i * 5} 30 l3 5 v34 h-6 v-34 Z`} fill={c} />
              ))}
              <line x1={x + 4} y1={86} x2={x + 30} y2={86} stroke="#78716c" strokeWidth={2.5} />
              {['#6d28d9', '#dc2626', '#16a34a', '#ec4899'].map((c, i) => (
                <rect key={c} x={x + 5 + i * 7} y={88} width={6} height={30} fill={c} />
              ))}
            </g>
          ))}
        </>
      )}
      {background === 'wood-kitchen' && (
        <>
          {planks('#a97c50', '#8a6238')}
          <rect x={2} y={16} width={34} height={44} fill="#7c4a2d" /><rect x={84} y={16} width={34} height={44} fill="#7c4a2d" />
          <rect x={6} y={20} width={26} height={36} fill="#96603a" /><rect x={88} y={20} width={26} height={36} fill="#96603a" />
          <rect y={112} width="120" height={10} fill="#d6c3a3" />
          <rect y={122} width="120" height="48" fill="#7c4a2d" />
          {[8, 42, 76].map((x) => <rect key={x} x={x} y={128} width={30} height={36} fill="#96603a" />)}
        </>
      )}
      {background === 'workshop' && (
        <>
          <rect width="120" height="170" fill="#e8e0d0" />
          {[26, 62, 98].map((y) => (
            <g key={y}>
              <rect x={2} y={y + 22} width={116} height={5} fill="#8a5a33" />
              {[6, 30, 54, 78, 98].map((x, i) => (
                <rect key={x} x={x} y={y + (i % 2) * 4} width={16} height={22 - (i % 2) * 4} fill={['#b45309', '#007d7a', '#78716c', '#f01457', '#2563eb'][i]} />
              ))}
            </g>
          ))}
          <rect y={146} width="120" height="24" fill="#a97c50" />
        </>
      )}
      {background === 'waiting-room' && (
        <>
          <rect width="120" height="170" fill="#d8e8cf" />
          <rect y={128} width="120" height="42" fill="#b9cdb0" />
          <rect x={44} y={18} width={32} height={24} fill="#f5f5f4" stroke="#94a98c" strokeWidth={2} />
          {[2, 92].map((x) => (
            <g key={x} fill="#facc15">
              <rect x={x} y={104} width={26} height={30} rx={4} />
              <rect x={x} y={130} width={26} height={9} rx={3} fill="#eab308" />
              <rect x={x + 3} y={139} width={4} height={18} fill="#78716c" />
              <rect x={x + 19} y={139} width={4} height={18} fill="#78716c" />
            </g>
          ))}
        </>
      )}
      {background === 'car' && (
        <>
          <rect width="120" height="170" fill="#334155" />
          <path d="M8 66 Q14 14 60 12 Q106 14 112 66 L104 74 L16 74 Z" fill="#bae6fd" />
          <circle cx={92} cy={30} r={8} fill="#fef08a" />
          <rect x={52} y={16} width={16} height={9} rx={2} fill="#1e293b" />
          <rect y={74} width="120" height="22" fill="#1e293b" />
          <rect x={0} y={96} width={38} height={74} rx={8} fill="#475569" />
          <rect x={82} y={96} width={38} height={74} rx={8} fill="#475569" />
          <circle cx={98} cy={104} r={13} fill="none" stroke="#0f172a" strokeWidth={4} />
        </>
      )}
      {background === 'trees' && (
        <>
          <rect width="120" height="170" fill="#bae6fd" />
          <rect y={132} width="120" height="38" fill="#4ade80" />
          {[12, 38, 84, 106].map((x, i) => (
            <g key={x}>
              <rect x={x - 3} y={74 + (i % 2) * 10} width={7} height={66} fill="#7c4a2d" />
              <circle cx={x} cy={52 + (i % 2) * 10} r={24 - (i % 2) * 4} fill={i % 2 ? '#16a34a' : '#22c55e'} />
              <circle cx={x - 14} cy={66 + (i % 2) * 10} r={15} fill="#15803d" />
              <circle cx={x + 14} cy={66 + (i % 2) * 10} r={15} fill="#16a34a" />
            </g>
          ))}
        </>
      )}
      {background === 'teal-wall' && (
        <>
          <rect width="120" height="170" fill="#0f766e" />
          <rect y={140} width="120" height="30" fill="#115e59" />
          <rect y={136} width="120" height="5" fill="#f5f5f4" />
          <rect x={6} y={22} width={26} height={34} fill="#fde7f0" stroke="#f5f5f4" strokeWidth={3} />
          <text x={13} y={48} fontSize={22} fontWeight="900" fill="#f01457">*</text>
          <rect x={90} y={30} width={22} height={26} fill="#d9f2f1" stroke="#f5f5f4" strokeWidth={3} />
          <text x={96} y={50} fontSize={16} fontWeight="900" fill="#007d7a">?</text>
        </>
      )}
      {background === 'cabin-porch' && (
        <>
          {planks('#6f4525', '#59331c')}
          <path d="M0 18 Q30 44 60 30 Q90 16 120 36" fill="none" stroke="#1c1917" strokeWidth={1.6} />
          {[8, 26, 44, 62, 80, 98, 114].map((x, i) => (
            <circle key={x} cx={x} cy={26 + Math.sin(i * 1.4) * 7} r={3.4} fill={['#fde68a', '#f9a8d4', '#5eead4'][i % 3]} />
          ))}
          <rect y={140} width="120" height="30" fill="#59331c" />
          {[8, 26, 88, 104].map((x, i) => (
            <g key={x}>
              <rect x={x} y={146} width={12} height={14} fill="#b45309" />
              <circle cx={x + 3} cy={142} r={4.5} fill={i % 2 ? '#f01457' : '#f472b6'} />
              <circle cx={x + 9} cy={140} r={4} fill="#facc15" />
              <circle cx={x + 6} cy={146} r={4} fill="#22c55e" />
            </g>
          ))}
        </>
      )}
    </svg>
  );
};

/** The flat player figure. Equipped earned item draws over the look,
 *  cut to the avatar's design (see ITEM_FIT). */
export const AvatarFigure: React.FC<{ look: AvatarLook; equipped?: string | null; size?: number }> = ({ look, equipped, size = 160 }) => {
  const w = look.body === 'slim' ? 0.82 : look.body === 'broad' ? 1.18 : 1;
  const cx = 60;
  const design = look.design ?? 'female';
  const fit = ITEM_FIT[design];
  // Silhouette per design: female narrower shoulders, tapered waist,
  // wider hips; male broader shoulders, straighter torso; neutral between.
  const shoulderW = 34 * w * (design === 'male' ? 1.14 : design === 'female' ? 0.92 : 1);
  const waistW = 31 * w * (design === 'female' ? 0.82 : design === 'male' ? 1.02 : 0.94);
  const hipW = 33 * w * (design === 'female' ? 1.08 : design === 'male' ? 0.94 : 1);
  const torsoW = shoulderW;
  const cloak = equipped === 'optimizers-cloak';
  const cape = equipped === 'leias-cape';
  // Closet piece (Amber's real clothing) overrides generic stock, cut
  // to the same design silhouette; an earned top worn over it wins.
  const closetTop = (equipped === 'jasons-shirt' || equipped === 'ambers-hoodie')
    ? undefined : closetPiece(look.closetTop);
  const leggings = look.closetBottom === 'geometric-leggings';
  const closetBottom = closetPiece(look.closetBottom);
  const closetAccessory = closetPiece(look.closetAccessory);
  const closetShoes = closetPiece(look.closetShoes);
  const bottomColor = closetBottom?.color ?? look.bottomColor;
  const bottomStyle = closetBottom?.bottomStyle ?? look.bottomStyle;
  const topColor = equipped === 'jasons-shirt' ? '#dc2626' : equipped === 'ambers-hoodie' ? '#f01457' : closetTop?.color ?? look.topColor;
  const topStyle = equipped === 'ambers-hoodie' ? 'hoodie' : equipped === 'jasons-shirt' ? 'tee'
    : closetTop ? (closetTop.shape === 'hoodie' ? 'hoodie' : closetTop.shape === 'tank' ? 'tank' : closetTop.shape === 'dress' ? 'dress' : 'tee')
    : look.topStyle;
  const longSleeve = closetTop?.shape === 'sweater' || closetTop?.shape === 'cardigan' || closetTop?.shape === 'longsleeve';
  return (
    <svg viewBox="0 0 120 170" width={size} height={size * (170 / 120)} role="img" aria-label="Your OS avatar" className="select-none">
      {/* cape / cloak behind body — drape follows the design's hips */}
      {cape && <path d={`M${cx - shoulderW} 52 Q${cx} 44 ${cx + shoulderW} 52 Q${cx + hipW + fit.capeFlare} 104 ${cx + hipW + fit.capeFlare} 150 L${cx - hipW - fit.capeFlare} 150 Q${cx - hipW - fit.capeFlare} 104 ${cx - shoulderW} 52 Z`} fill="#6d28d9" />}
      {cloak && <path d={`M${cx - shoulderW - 3} 42 Q${cx} 34 ${cx + shoulderW + 3} 42 Q${cx + hipW + fit.cloakFlare} 108 ${cx + hipW + fit.cloakFlare} 158 L${cx - hipW - fit.cloakFlare} 158 Q${cx - hipW - fit.cloakFlare} 108 ${cx - shoulderW - 3} 42 Z`} fill="#57534e" />}
      {/* long hair behind */}
      {look.hairStyle === 'long' && <rect x={cx - 17} y={18} width={34} height={62} rx={16} fill={look.hairColor} />}
      {/* legs / bottoms */}
      {leggings && topStyle !== 'dress' ? (
        <>
          {/* black/white/pink geometric leggings, fitted to the hips */}
          <rect x={cx - hipW} y={100} width={hipW * 2} height={14} fill="#1c1917" />
          <rect x={cx - 15} y={104} width={12} height={56} fill="#1c1917" />
          <rect x={cx + 3} y={104} width={12} height={56} fill="#1c1917" />
          {[112, 128, 144].map((y, i) => (
            <g key={y}>
              <path d={`M${cx - 9} ${y} l5 6 l-5 6 l-5 -6 Z`} fill={i % 2 ? '#f5f5f4' : '#f01457'} />
              <path d={`M${cx + 9} ${y + 4} l5 6 l-5 6 l-5 -6 Z`} fill={i % 2 ? '#f01457' : '#f5f5f4'} />
            </g>
          ))}
        </>
      ) : bottomStyle === 'skirt' || topStyle === 'dress' ? (
        <>
          <path d={`M${cx - hipW} 104 L${cx + hipW} 104 L${cx + hipW + 8} 132 L${cx - hipW - 8} 132 Z`} fill={topStyle === 'dress' ? topColor : bottomColor} />
          <rect x={cx - 13} y={132} width={9} height={28} fill={look.skin} />
          <rect x={cx + 4} y={132} width={9} height={28} fill={look.skin} />
        </>
      ) : bottomStyle === 'shorts' ? (
        <>
          <rect x={cx - hipW} y={104} width={hipW * 2} height={20} fill={bottomColor} />
          <rect x={cx - 14} y={124} width={10} height={36} fill={look.skin} />
          <rect x={cx + 4} y={124} width={10} height={36} fill={look.skin} />
        </>
      ) : (
        <>
          <rect x={cx - hipW} y={100} width={hipW * 2} height={14} fill={bottomColor} />
          <rect x={cx - 15} y={104} width={12} height={56} fill={bottomColor} />
          <rect x={cx + 3} y={104} width={12} height={56} fill={bottomColor} />
        </>
      )}
      {/* shoes — closet pair if chosen */}
      {closetShoes?.id.includes('boots') ? (
        <g fill={closetShoes.color}>
          <rect x={cx - 15} y={138} width={11} height={26} rx={3} /><rect x={cx + 4} y={138} width={11} height={26} rx={3} />
        </g>
      ) : (
        <g fill={closetShoes?.color ?? '#1c1917'}>
          <rect x={cx - 16} y={158} width={14} height={6} rx={3} />
          <rect x={cx + 2} y={158} width={14} height={6} rx={3} />
          {closetShoes?.id === 'black-platform-heels' && (<><rect x={cx - 16} y={160} width={4} height={8} /><rect x={cx + 12} y={160} width={4} height={8} /></>)}
        </g>
      )}
      {/* arms — sleeves cut to the design's shoulder */}
      <rect x={cx - torsoW - fit.sleeveW} y={60} width={fit.sleeveW} height={topStyle === 'tank' ? 44 : longSleeve ? 54 : 40} rx={4} fill={topStyle === 'tank' ? look.skin : topColor} transform={`rotate(6 ${cx - torsoW} 60)`} />
      <rect x={cx + torsoW} y={60} width={fit.sleeveW} height={topStyle === 'tank' ? 44 : longSleeve ? 54 : 40} rx={4} fill={topStyle === 'tank' ? look.skin : topColor} transform={`rotate(-6 ${cx + torsoW} 60)`} />
      {/* SNOOPY'S CLOSET sleeve lettering, neon pink / teal */}
      {closetTop?.id === 'snoopys-closet' && (
        <>
          <text x={cx - torsoW - fit.sleeveW / 2 - 4} y={112} fontSize={6.5} fontWeight="900" fill="#ff2e88"
            transform={`rotate(-84 ${cx - torsoW - fit.sleeveW / 2 - 4} 112)`}>SNOOPY'S</text>
          <text x={cx + torsoW + fit.sleeveW / 2 + 4} y={112} fontSize={6.5} fontWeight="900" fill="#2dd4bf"
            transform={`rotate(84 ${cx + torsoW + fit.sleeveW / 2 + 4} 112)`}>CLOSET</text>
        </>
      )}
      {/* AMBER'S CLOSET sleeve lettering, neon pink / teal (round 3) */}
      {closetTop?.id === 'ambers-closet-longsleeve' && (
        <>
          <text x={cx - torsoW - fit.sleeveW / 2 - 4} y={112} fontSize={6.5} fontWeight="900" fill="#ff2e88"
            transform={`rotate(-84 ${cx - torsoW - fit.sleeveW / 2 - 4} 112)`}>AMBER'S</text>
          <text x={cx + torsoW + fit.sleeveW / 2 + 4} y={112} fontSize={6.5} fontWeight="900" fill="#2dd4bf"
            transform={`rotate(84 ${cx + torsoW + fit.sleeveW / 2 + 4} 112)`}>CLOSET</text>
        </>
      )}
      {/* torso — earned tops follow this same design silhouette */}
      <path d={`M${cx - shoulderW} 56 L${cx + shoulderW} 56 L${cx + waistW} 108 L${cx - waistW} 108 Z`} fill={topColor} />
      {/* Jason's shirt neckline per design: scoop / crew / V */}
      {equipped === 'jasons-shirt' && (design === 'female'
        ? <path d={`M${cx - fit.neckW} 56 Q${cx} ${56 + fit.hoodDrop} ${cx + fit.neckW} 56 L${cx + fit.neckW} 52 Q${cx} ${52 + fit.hoodDrop} ${cx - fit.neckW} 52 Z`} fill="#b91c1c" />
        : design === 'male'
          ? <path d={`M${cx - fit.neckW} 56 Q${cx} 61 ${cx + fit.neckW} 56 L${cx + fit.neckW} 52 Q${cx} 57 ${cx - fit.neckW} 52 Z`} fill="#b91c1c" />
          : <path d={`M${cx - fit.neckW} 52 L${cx} 64 L${cx + fit.neckW} 52 L${cx + fit.neckW - 3} 52 L${cx} 60 L${cx - fit.neckW + 3} 52 Z`} fill="#b91c1c" />)}
      {topStyle === 'hoodie' && (
        <>
          <path d={`M${cx - fit.hoodW} 52 Q${cx} ${52 + fit.hoodDrop + 5} ${cx + fit.hoodW} 52 L${cx + fit.hoodW - 3} 44 Q${cx} ${44 + fit.hoodDrop} ${cx - fit.hoodW + 3} 44 Z`} fill={topColor} stroke="rgba(0,0,0,.25)" />
          <rect x={cx - waistW * 0.45} y={88} width={waistW * 0.9} height={14} rx={3} fill="rgba(0,0,0,.18)" />
        </>
      )}
      {/* closet garment details, scaled to the design's chest */}
      {closetTop?.id === 'rebel-hoodie' && (
        <g fill="#0a0a0a" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="900">
          <text x={cx} y={80} fontSize={13 * fit.emblem} letterSpacing={1} textLength={waistW * 1.72} lengthAdjust="spacingAndGlyphs">REBEL</text>
          <text x={cx} y={95} fontSize={13 * fit.emblem} letterSpacing={1} textLength={waistW * 1.72} lengthAdjust="spacingAndGlyphs">STATE</text>
        </g>
      )}
      {closetTop?.id === 'rust-smile-tank' && (
        <text x={cx} y={88} textAnchor="middle" fontSize={15 * fit.emblem} fontStyle="italic" fontFamily="'Segoe Script', cursive" fill="#ffffff">Smile</text>
      )}
      {closetTop?.id === 'blue-graphic-tee' && (
        <g textAnchor="middle">
          <text x={cx} y={86} fontSize={20 * fit.emblem} fontWeight="900" fill="#f472b6">*</text>
          <path d={`M${cx - waistW * 0.6} 94 q${waistW * 0.3} -6 ${waistW * 0.6} 0 q${waistW * 0.3} 6 ${waistW * 0.6} 0`} stroke="#f9a8d4" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        </g>
      )}
      {closetTop?.id === 'black-band-tee' && (
        <path d={`M${cx + 4} 64 L${cx - 8} 88 L${cx - 1} 88 L${cx - 5} 104 L${cx + 9} 80 L${cx + 2} 80 Z`} fill="#facc15" />
      )}
      {closetTop?.shape === 'sweater' && (
        <g stroke="rgba(255,255,255,.22)" strokeWidth={1.6}>
          {[68, 78, 88, 98].map((y) => <line key={y} x1={cx - waistW} y1={y} x2={cx + waistW} y2={y} />)}
        </g>
      )}
      {closetTop?.shape === 'cowl' && (
        <path d={`M${cx - fit.hoodW} 54 Q${cx} ${54 + fit.hoodDrop + 8} ${cx + fit.hoodW} 54 L${cx + fit.hoodW - 4} 62 Q${cx} ${62 + fit.hoodDrop + 6} ${cx - fit.hoodW + 4} 62 Z`} fill="#db2777" />
      )}
      {closetTop?.shape === 'cardigan' && (
        <>
          <path d={`M${cx - fit.neckW} 56 L${cx} 84 L${cx + fit.neckW} 56 L${cx + waistW * 0.5} 108 L${cx - waistW * 0.5} 108 Z`} fill="#f5f5f4" />
          {[88, 98].map((y) => <circle key={y} cx={cx + waistW * 0.52} cy={y} r={1.8} fill="#44403c" />)}
        </>
      )}
      {closetTop?.pattern && (
        <g opacity={0.55}>
          {closetTop.pattern === 'stripes' && [66, 80, 94].map((y) => <rect key={y} x={cx - waistW} y={y} width={waistW * 2} height={7} fill="#22c55e" />)}
          {closetTop.pattern === 'checker' && [0,1,2,3].map((r) => [0,1,2,3,4].map((c) => (r + c) % 2 === 0 && <rect key={`${r}-${c}`} x={cx - waistW + c * waistW * 0.4} y={60 + r * 12} width={waistW * 0.4} height={12} fill="#1c1917" />))}
          {closetTop.pattern === 'plaid' && (<>{[-0.6,-0.2,0.2,0.6].map((f) => <line key={f} x1={cx + waistW * f} y1={56} x2={cx + waistW * f} y2={108} stroke="#f5f5f4" strokeWidth={2} />)}{[68,84,100].map((y) => <line key={y} x1={cx - waistW} y1={y} x2={cx + waistW} y2={y} stroke="#f5f5f4" strokeWidth={2} />)}</>)}
          {(closetTop.pattern === 'floral' || closetTop.pattern === 'leopard' || closetTop.pattern === 'camo' || closetTop.pattern === 'lace') &&
            [[-14,68],[0,64],[14,70],[-8,82],[10,86],[-16,96],[2,98],[16,100]].map(([dx,y],i) => <circle key={i} cx={cx + dx} cy={y} r={closetTop.pattern === 'floral' ? 3.4 : 2.6} fill={closetTop.pattern === 'floral' ? '#fff7ed' : closetTop.pattern === 'lace' ? '#f5f5f4' : '#44403c'} />)}
        </g>
      )}
      {closetBottom?.pattern && topStyle !== 'dress' && (
        <g opacity={0.6}>
          {[112,126,140,152].map((y,i) => <circle key={y} cx={cx + (i % 2 ? 9 : -9)} cy={y} r={3} fill={closetBottom.pattern === 'galaxy' ? '#5eead4' : '#fff7ed'} />)}
          {[118,134,148].map((y,i) => <circle key={y} cx={cx + (i % 2 ? -9 : 9)} cy={y} r={2.4} fill={closetBottom.pattern === 'galaxy' ? '#f9a8d4' : '#44403c'} />)}
        </g>
      )}
      {closetTop?.label && (
        <text x={cx} y={88} textAnchor="middle" fontSize={closetTop.label.length > 6 ? 9 : 13} fontWeight="900"
          fill={closetTop.id === 'bad-habits-hoodie' ? '#fb923c' : '#f5f5f4'}>{closetTop.label}</text>
      )}
      {equipped === 'jasons-shirt' && <text x={cx} y={92} textAnchor="middle" fontSize={30 * fit.emblem} fontWeight="900" fill="#60d0f8">?</text>}
      {equipped === 'ambers-hoodie' && <text x={cx} y={84} textAnchor="middle" fontSize={22 * fit.emblem} fontWeight="900" fill="#ffffff">*</text>}
      {/* Leia's cape clasps at this design's shoulders */}
      {cape && (
        <>
          <circle cx={cx - shoulderW + 4} cy={56} r={3.5} fill="#f59e0b" />
          <circle cx={cx + shoulderW - 4} cy={56} r={3.5} fill="#f59e0b" />
          <text x={cx + hipW + fit.capeFlare - 13} y={138} fontSize={16 * fit.emblem} fill="#f59e0b">☾</text>
        </>
      )}
      {/* Optimizer's cloak front opening follows the torso taper */}
      {cloak && <path d={`M${cx - fit.neckW} 52 L${cx - waistW * 0.55} 150 L${cx + waistW * 0.55} 150 L${cx + fit.neckW} 52 Q${cx} 58 ${cx - fit.neckW} 52 Z`} fill="#44403c" opacity={0.55} />}
      {/* neck + head — neck width per design so the collar sits right */}
      <rect x={cx - fit.neckW * 0.55} y={44} width={fit.neckW * 1.1} height={12} fill={look.skin} />
      {equipped === 'snoopsters-collar' && (
        <>
          <rect x={cx - fit.neckW - 2} y={50 - fit.collarH / 2} width={(fit.neckW + 2) * 2} height={fit.collarH} rx={fit.collarH / 2} fill="#dc2626" />
          <circle cx={cx} cy={50 + fit.collarH / 2 + 2} r={3 * fit.emblem} fill="#f59e0b" />
          <text x={cx} y={50 + fit.collarH / 2 + 4.5} textAnchor="middle" fontSize={6 * fit.emblem} fontWeight="900" fill="#92400e">!</text>
        </>
      )}
      {/* lanyard from the closet, badge at the chest */}
      {(look.lanyard ?? 'none') !== 'none' && (
        <g>
          <path d={`M${cx - fit.neckW} 50 L${cx} 84 L${cx + fit.neckW} 50`} fill="none"
            stroke={look.lanyard === 'yellow' ? '#facc15' : look.lanyard === 'orange' ? '#f97316' : '#1c1917'} strokeWidth={3} strokeLinejoin="round" />
          <rect x={cx - 6} y={84} width={12} height={15} rx={2} fill="#f5f5f4" stroke="#a8a29e" />
          <circle cx={cx} cy={89} r={2.6} fill="#f01457" />
          <line x1={cx - 3.5} y1={94.5} x2={cx + 3.5} y2={94.5} stroke="#a8a29e" strokeWidth={1.4} />
        </g>
      )}
      {design === 'male'
        ? <path d={`M${cx - 17} 30 A17 16 0 0 1 ${cx + 17} 30 L${cx + 13} 46 Q${cx} 52 ${cx - 13} 46 Z`} fill={look.skin} />
        : <circle cx={cx} cy={32} r={17} fill={look.skin} />}
      {/* facial hair (male / neutral designs) */}
      {design !== 'female' && look.facialHair === 'beard' && (
        <path d={`M${cx - 16} 34 Q${cx - 15} 54 ${cx} 56 Q${cx + 15} 54 ${cx + 16} 34 Q${cx + 8} 44 ${cx} 44 Q${cx - 8} 44 ${cx - 16} 34 Z`} fill={look.hairColor} />
      )}
      {design !== 'female' && look.facialHair === 'goatee' && (
        <path d={`M${cx - 7} 42 Q${cx} 56 ${cx + 7} 42 Q${cx} 47 ${cx - 7} 42 Z`} fill={look.hairColor} />
      )}
      {design !== 'female' && look.facialHair === 'mustache' && (
        <path d={`M${cx - 9} 39 Q${cx - 4} 36 ${cx} 39 Q${cx + 4} 36 ${cx + 9} 39 Q${cx + 4} 43 ${cx} 41 Q${cx - 4} 43 ${cx - 9} 39 Z`} fill={look.hairColor} />
      )}
      {/* face */}
      <circle cx={cx - 6} cy={32} r={1.8} fill="#1c1917" />
      <circle cx={cx + 6} cy={32} r={1.8} fill="#1c1917" />
      {design === 'female' && (
        <g stroke="#1c1917" strokeWidth={1.4} strokeLinecap="round">
          <line x1={cx - 9} y1={29} x2={cx - 11} y2={27} />
          <line x1={cx + 9} y1={29} x2={cx + 11} y2={27} />
        </g>
      )}
      {design === 'female' && (
        <>
          <circle cx={cx - 11} cy={38} r={3.4} fill="#f01457" opacity={0.28} />
          <circle cx={cx + 11} cy={38} r={3.4} fill="#f01457" opacity={0.28} />
        </>
      )}
      {design === 'male' && (
        <g stroke="#1c1917" strokeWidth={2.6} strokeLinecap="round">
          <line x1={cx - 10} y1={27} x2={cx - 3} y2={27} />
          <line x1={cx + 3} y1={27} x2={cx + 10} y2={27} />
        </g>
      )}
      <path d={`M${cx - 5} 40 Q${cx} 44 ${cx + 5} 40`} stroke={design === 'female' ? '#c40f47' : '#1c1917'} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      {/* hair */}
      {look.hairStyle === 'bun' && (
        <>
          <circle cx={cx + 9} cy={13} r={8} fill={look.hairColor} />
          <path d={`M${cx - 17} 32 A17 17 0 0 1 ${cx + 17} 32 L${cx + 17} 24 A17 15 0 0 0 ${cx - 17} 24 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <path d={`M${cx - 14} 20 Q${cx - 6} 14 ${cx + 2} 16 L${cx - 2} 24 Q${cx - 9} 23 ${cx - 14} 27 Z`} fill={look.streakColor} />}
        </>
      )}
      {look.hairStyle === 'long' && (
        <>
          <path d={`M${cx - 17} 34 A17 17 0 0 1 ${cx + 17} 34 L${cx + 15} 22 A16 14 0 0 0 ${cx - 15} 22 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <rect x={cx + 10} y={26} width={6} height={48} rx={3} fill={look.streakColor} />}
        </>
      )}
      {look.hairStyle === 'short' && (
        <>
          <path d={`M${cx - 17} 30 A17 17 0 0 1 ${cx + 17} 30 L${cx + 16} 20 A16 14 0 0 0 ${cx - 16} 20 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <path d={`M${cx + 4} 15 Q${cx + 12} 16 ${cx + 15} 22 L${cx + 7} 24 Q${cx + 4} 20 ${cx + 4} 15 Z`} fill={look.streakColor} />}
        </>
      )}
      {look.hairStyle === 'curly' && (
        <>
          {[-13, -6, 1, 8, 14].map((dx, i) => (
            <circle key={dx} cx={cx + dx} cy={i % 2 ? 16 : 20} r={8} fill={i === 3 && look.streakColor !== 'none' ? look.streakColor : look.hairColor} />
          ))}
        </>
      )}
      {look.hairStyle === 'mohawk' && (
        <>
          <path d={`M${cx - 5} 30 L${cx - 3} 2 L${cx + 4} 8 L${cx + 5} 30 Z`} fill={look.hairColor} />
          {look.streakColor !== 'none' && <path d={`M${cx + 1} 6 L${cx + 4} 8 L${cx + 5} 30 L${cx + 2} 30 Z`} fill={look.streakColor} />}
        </>
      )}
      {cloak && <path d={`M${cx - fit.hoodW - 7} 38 A${fit.hoodW + 7} ${fit.hoodW + 6} 0 0 1 ${cx + fit.hoodW + 7} 38 L${cx + fit.hoodW + 2} ${38 - fit.hoodDrop - 8} A${fit.hoodW + 3} ${fit.hoodW + 2} 0 0 0 ${cx - fit.hoodW - 2} ${38 - fit.hoodDrop - 8} Z`} fill="#44403c" />}
      {/* accessories */}
      {look.accessory === 'cap' && (
        <>
          <path d={`M${cx - 17} 24 A17 15 0 0 1 ${cx + 17} 24 Z`} fill="#007d7a" />
          <rect x={cx + 8} y={22} width={20} height={5} rx={2.5} fill="#005c5a" />
        </>
      )}
      {look.accessory === 'glasses' && (
        <g stroke="#1c1917" strokeWidth={2} fill="none">
          <circle cx={cx - 7} cy={32} r={6} /><circle cx={cx + 7} cy={32} r={6} />
          <line x1={cx - 1} y1={32} x2={cx + 1} y2={32} />
        </g>
      )}
      {look.accessory === 'star-glasses' && (
        <g fill="#f01457">
          <text x={cx - 13} y={39} fontSize="17">★</text>
          <text x={cx + 1} y={39} fontSize="17">★</text>
        </g>
      )}
      {/* closet accessory: glasses / cap / jewelry / bag / belt */}
      {closetAccessory && (closetAccessory.id.includes('sunglasses') || closetAccessory.id === 'grey-glasses') && (
        <g stroke={closetAccessory.color} strokeWidth={2.4} fill="rgba(28,25,23,.55)">
          <circle cx={cx - 7} cy={32} r={6.5} /><circle cx={cx + 7} cy={32} r={6.5} />
          <line x1={cx - 1} y1={32} x2={cx + 1} y2={32} />
        </g>
      )}
      {closetAccessory?.id === 'black-cap' && (
        <g><path d={`M${cx - 17} 24 A17 15 0 0 1 ${cx + 17} 24 Z`} fill="#1c1917" /><rect x={cx + 8} y={22} width={20} height={5} rx={2.5} fill="#27272a" /></g>
      )}
      {closetAccessory?.id === 'hoop-earrings' && (
        <g fill="none" stroke="#c0c0c0" strokeWidth={1.8}><circle cx={cx - 18} cy={40} r={5} /><circle cx={cx + 18} cy={40} r={5} /></g>
      )}
      {closetAccessory?.id.includes('necklace') && (
        <g>
          <path d={`M${cx - 9} 50 Q${cx} 72 ${cx + 9} 50`} fill="none" stroke={closetAccessory.color} strokeWidth={2} />
          <circle cx={cx} cy={68} r={3} fill={closetAccessory.color} />
          {closetAccessory.id === 'cross-necklace' && <text x={cx} y={76} textAnchor="middle" fontSize={10} fill={closetAccessory.color}>†</text>}
          {closetAccessory.id === 'heart-pendant-necklace' && <text x={cx} y={76} textAnchor="middle" fontSize={9} fill="#c0c0c0">♥</text>}
        </g>
      )}
      {closetAccessory && (closetAccessory.id.includes('bag') || closetAccessory.id === 'grey-backpack') && (
        <g>
          <path d={`M${cx + shoulderW} 62 L${cx + hipW + 8} 104`} stroke="#44403c" strokeWidth={3} />
          <rect x={cx + hipW - 2} y={100} width={20} height={16} rx={4} fill={closetAccessory.color} stroke="#a8a29e" />
        </g>
      )}
      {closetAccessory?.id.includes('belt') && (
        <g><rect x={cx - waistW} y={102} width={waistW * 2} height={6} fill={closetAccessory.color} /><rect x={cx - 4} y={102} width={8} height={6} fill="none" stroke="#d4d4d8" strokeWidth={1.6} /></g>
      )}
      {closetAccessory?.id === 'grey-knit-beanie' && (
        <g><path d={`M${cx - 17} 26 A17 15 0 0 1 ${cx + 17} 26 Z`} fill="#9ca3af" /><rect x={cx - 18} y={24} width={36} height={6} rx={3} fill="#6b7280" /></g>
      )}
      {(closetAccessory?.id === 'black-scarf' || closetAccessory?.id === 'plaid-fringed-shawl') && (
        <g>
          <path d={`M${cx - 14} 50 Q${cx} 62 ${cx + 14} 50 L${cx + 12} 60 Q${cx} 70 ${cx - 12} 60 Z`} fill={closetAccessory.color} stroke="#a8a29e" strokeWidth={1} />
          {closetAccessory.id === 'plaid-fringed-shawl' && [-8, 0, 8].map((dx) => <line key={dx} x1={cx + dx} y1={52} x2={cx + dx} y2={64} stroke="#1c1917" strokeWidth={1.6} />)}
          <rect x={cx + 4} y={60} width={9} height={22} rx={2} fill={closetAccessory.color} stroke="#a8a29e" strokeWidth={1} />
        </g>
      )}
    </svg>
  );
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5">{label}</div>
    <div className="flex flex-wrap gap-1.5">{children}</div>
  </div>
);

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({ active, onClick, children }) => (
  <button onClick={onClick}
    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${active ? 'bg-[#f01457] text-white' : 'bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200'}`}>
    {children}
  </button>
);

const Swatch: React.FC<{ color: string; active: boolean; onClick: () => void; label: string }> = ({ color, active, onClick, label }) => (
  <button onClick={onClick} aria-label={label} title={label}
    className={`w-8 h-8 rounded-full border-2 ${active ? 'border-[#f01457] scale-110' : 'border-stone-300 dark:border-white/20'}`}
    style={{ background: color === 'none' ? 'repeating-linear-gradient(45deg,#e7e5e4 0 4px,#fff 4px 8px)' : color }} />
);

export const AvatarCreator: React.FC<{
  look: AvatarLook;
  earnedItems: string[];
  equippedItem: string | null;
  onSave: (look: AvatarLook) => void;
  onEquip: (itemId: string | null) => void;
}> = ({ look: saved, earnedItems, equippedItem, onSave, onEquip }) => {
  const [draft, setDraft] = useState<AvatarLook>(saved);
  const [justSaved, setJustSaved] = useState(false);
  const set = (patch: Partial<AvatarLook>) => { setDraft((d) => ({ ...d, ...patch })); setJustSaved(false); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <section className="bg-white dark:bg-[#02142e] border-2 border-stone-800 dark:border-amber-400/40 rounded-3xl p-5 shadow-sm">
      <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-rose-600">Changing station · your look</div>
      <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">
        This is you in The OS. Build your look — it saves on this device, same as your tickets and XP.
      </p>

      <div className="flex flex-col sm:flex-row gap-5 mt-4">
        <div className="relative shrink-0 mx-auto sm:mx-0 rounded-3xl border-2 border-stone-800/70 px-6 py-4 overflow-hidden">
          <AvatarBackdrop background={draft.background ?? 'gradient'} className="absolute inset-0 w-full h-full" />
          <div className="relative">
            <AvatarFigure look={draft} equipped={equippedItem} size={150} />
          </div>
        </div>

        <div className="flex-1 space-y-4 min-w-0">
          <Row label="Design">
            {(['female', 'male', 'neutral'] as AvatarDesign[]).map((d) => (
              <Chip key={d} active={(draft.design ?? 'female') === d} onClick={() => set(designDefaults(d))}>{d}</Chip>
            ))}
          </Row>
          <Row label="Skin tone">
            {SKINS.map((c) => <Swatch key={c} color={c} label={`Skin ${c}`} active={draft.skin === c} onClick={() => set({ skin: c })} />)}
          </Row>
          <Row label="Body">
            {(['slim', 'regular', 'broad'] as BodyShape[]).map((b) => (
              <Chip key={b} active={draft.body === b} onClick={() => set({ body: b })}>{b}</Chip>
            ))}
          </Row>
          <Row label="Hair style">
            {(['bun', 'long', 'short', 'curly', 'mohawk', 'bald'] as HairStyle[]).map((h) => (
              <Chip key={h} active={draft.hairStyle === h} onClick={() => set({ hairStyle: h })}>{h === 'bun' ? 'Messy bun' : h}</Chip>
            ))}
          </Row>
          {(draft.design ?? 'female') !== 'female' && (
            <Row label="Facial hair">
              {(['none', 'beard', 'mustache', 'goatee'] as FacialHair[]).map((f) => (
                <Chip key={f} active={(draft.facialHair ?? 'none') === f} onClick={() => set({ facialHair: f })}>{f}</Chip>
              ))}
            </Row>
          )}
          <Row label="Hair color">
            {HAIR_COLORS.map((c) => <Swatch key={c} color={c} label={`Hair ${c}`} active={draft.hairColor === c} onClick={() => set({ hairColor: c })} />)}
          </Row>
          <Row label="Streak">
            <Swatch color="none" label="No streak" active={draft.streakColor === 'none'} onClick={() => set({ streakColor: 'none' })} />
            {HAIR_COLORS.map((c) => <Swatch key={c} color={c} label={`Streak ${c}`} active={draft.streakColor === c} onClick={() => set({ streakColor: c })} />)}
          </Row>
          <Row label="Top">
            {(['tee', 'hoodie', 'tank', 'dress'] as TopStyle[]).map((t) => (
              <Chip key={t} active={!draft.closetTop && draft.topStyle === t} onClick={() => set({ topStyle: t, closetTop: null })}>{t}</Chip>
            ))}
          </Row>
          <Row label="Top color">
            {CLOTH_COLORS.map((c) => <Swatch key={c} color={c} label={`Top ${c}`} active={!draft.closetTop && draft.topColor === c} onClick={() => set({ topColor: c, closetTop: null })} />)}
          </Row>
          <Row label="Bottoms">
            {(['pants', 'shorts', 'skirt'] as BottomStyle[]).map((b) => (
              <Chip key={b} active={!draft.closetBottom && draft.bottomStyle === b} onClick={() => set({ bottomStyle: b, closetBottom: null })}>{b}</Chip>
            ))}
          </Row>
          <Row label="Bottom color">
            {CLOTH_COLORS.map((c) => <Swatch key={c} color={c} label={`Bottom ${c}`} active={!draft.closetBottom && draft.bottomColor === c} onClick={() => set({ bottomColor: c, closetBottom: null })} />)}
          </Row>
          <Row label="Accessory">
            {(['none', 'cap', 'glasses', 'star-glasses'] as Accessory[]).map((a) => (
              <Chip key={a} active={draft.accessory === a} onClick={() => set({ accessory: a })}>{a.replace('-', ' ')}</Chip>
            ))}
          </Row>

          <div>
            <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5">
              From your closet · your real clothes
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {CLOSET_PIECES.map((piece) => {
                const lanyardValue = piece.id === 'black-lanyard' ? 'black' : piece.id === 'orange-lanyard' ? 'orange' : 'yellow';
                const active = piece.slot === 'top' ? draft.closetTop === piece.id
                  : piece.slot === 'bottom' ? draft.closetBottom === piece.id
                  : piece.slot === 'accessory' ? draft.closetAccessory === piece.id
                  : piece.slot === 'shoes' ? draft.closetShoes === piece.id
                  : (draft.lanyard ?? 'none') === lanyardValue;
                const preview: AvatarLook = piece.slot === 'top' ? { ...draft, closetTop: piece.id }
                  : piece.slot === 'bottom' ? { ...draft, closetBottom: piece.id }
                  : piece.slot === 'accessory' ? { ...draft, closetAccessory: piece.id }
                  : piece.slot === 'shoes' ? { ...draft, closetShoes: piece.id }
                  : { ...draft, lanyard: lanyardValue };
                return (
                  <button key={piece.id} aria-pressed={active}
                    onClick={() => set(piece.slot === 'top' ? { closetTop: active ? null : piece.id }
                      : piece.slot === 'bottom' ? { closetBottom: active ? null : piece.id }
                      : piece.slot === 'accessory' ? { closetAccessory: active ? null : piece.id }
                      : piece.slot === 'shoes' ? { closetShoes: active ? null : piece.id }
                      : { lanyard: active ? 'none' : lanyardValue })}
                    className={`flex flex-col items-center rounded-xl px-1 pt-1.5 pb-1 border-2 ${active ? 'border-[#f01457] bg-rose-50 dark:bg-rose-500/10' : 'border-transparent bg-stone-100 dark:bg-white/10'}`}>
                    <AvatarFigure look={preview} size={38} />
                    <span className="text-[9.5px] font-bold leading-tight text-center text-stone-700 dark:text-stone-200 mt-0.5">{piece.name}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-stone-400 italic mt-1">Tap again to take a piece off. Every piece is cut to your {(draft.design ?? 'female')} avatar.</p>
          </div>
          <div>
            <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5">
              Behind your back · background
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {BACKGROUNDS.map((bg) => {
                const active = (draft.background ?? 'gradient') === bg.id;
                return (
                  <button key={bg.id} aria-pressed={active} onClick={() => set({ background: bg.id })}
                    className={`flex flex-col items-center rounded-xl p-1 border-2 ${active ? 'border-[#f01457] bg-rose-50 dark:bg-rose-500/10' : 'border-transparent bg-stone-100 dark:bg-white/10'}`}>
                    <span className="relative block w-full h-12 rounded-lg overflow-hidden">
                      <AvatarBackdrop background={bg.id} className="absolute inset-0 w-full h-full" />
                    </span>
                    <span className="text-[9px] font-bold leading-tight text-center text-stone-700 dark:text-stone-200 mt-0.5">{bg.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button onClick={() => { onSave(draft); setJustSaved(true); }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide bg-[#f01457] text-white hover:bg-[#c40f47]">
              <Check className="w-3.5 h-3.5" /> {justSaved && !dirty ? 'Saved ✓' : 'Save my look'}
            </button>
            <button onClick={() => set({ ...randomLook(draft.design ?? 'female'), background: draft.background ?? 'gradient' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide bg-[#007d7a] text-white hover:bg-[#005c5a]">
              <Shuffle className="w-3.5 h-3.5" /> Randomize
            </button>
            <button onClick={() => set(DEFAULT_LOOK)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200">
              Back to Ambo
            </button>
          </div>
          {dirty && <p className="text-[11px] text-stone-400 italic">Unsaved changes — tap Save my look to wear it in the yard.</p>}
        </div>
      </div>

      <div className="mt-6">
        <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-stone-500 dark:text-stone-400">Earned items</div>
        <p className="text-[11px] text-stone-400 italic mt-1">
          Earned by changing the world, worn at the changing station. Each one is received in your
          avatar's design — cut to your {(draft.design ?? 'female')} avatar, and it re-fits if you switch.
          Previews below are on your avatar. None earned yet — they unlock as you restore color.
        </p>
        <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {EARNED_ITEMS.map((item) => {
            const earned = earnedItems.includes(item.id);
            const equipped = equippedItem === item.id;
            return (
              <li key={item.id} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${earned ? 'bg-stone-50 dark:bg-white/5' : 'bg-stone-100/60 dark:bg-white/5'}`}>
                <span className="relative shrink-0 rounded-lg px-1 pt-1" style={{ background: 'linear-gradient(180deg,#fdf6ec 0%,#fde7f0 70%,#d9f2f1 100%)' }}>
                  <AvatarFigure look={draft} equipped={item.id} size={40} />
                  {!earned && <span className="absolute -top-1.5 -right-1.5 text-[11px]" aria-hidden>🔒</span>}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-stone-700 dark:text-stone-200">{item.name}</span>
                  <span className="block text-[11px] text-stone-400">
                    {earned
                      ? (equipped
                        ? `Wearing it now — fitted to your ${(draft.design ?? 'female')} avatar`
                        : `Received for your ${(draft.design ?? 'female')} avatar — ready to wear`)
                      : `${item.hint} · arrives fitted to your ${(draft.design ?? 'female')} avatar`}
                  </span>
                </span>
                {earned ? (
                  <button onClick={() => onEquip(equipped ? null : item.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase ${equipped ? 'bg-stone-200 text-stone-600 dark:bg-white/10 dark:text-stone-200' : 'bg-[#007d7a] text-white'}`}>
                    {equipped ? 'Take off' : 'Wear'}
                  </button>
                ) : (
                  <Lock className="w-4 h-4 text-stone-400 shrink-0" aria-label="Locked" />
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};
