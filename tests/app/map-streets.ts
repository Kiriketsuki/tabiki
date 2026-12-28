/**
 * The largest part of a map that one colour may have, from 0 to 1. Pins on an empty paper
 * have many colours too, so a number of colours is not enough.
 *
 * The phone measures the complete map. An empty one had 94 % in its largest colour, and
 * saved ones had 56 % and 23 %. A smaller cut from the middle of older pictures had 97 %
 * when it was empty, and at most 47 % when it was saved.
 */
export const LARGEST = 0.75
