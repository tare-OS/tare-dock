/*
* Dhruva GNOME Extension
* Copyright (C) 2026 NarkAgni
*
* This program is free software: you can redistribute it and/or modify
* it under the terms of the GNU General Public License as published by
* the Free Software Foundation, either version 3 of the License, or
* any later version.
*
* This program is distributed in the hope that it will be useful,
* but WITHOUT ANY WARRANTY; without even the implied warranty of
* MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
* GNU General Public License for more details.
*
* You should have received a copy of the GNU General Public License
* along with this program. If not, see <https://www.gnu.org/licenses/>.
*/


import { test, assertEqual } from './lib/assert.js';
import { evaluate } from '../src/ui/startmenu/Calculator.js';


const point = text => evaluate(text, '.');
const comma = text => evaluate(text, ',');

test('evaluate: the usual order of operations', () => {
    assertEqual(point('1+2*3'), '7', 'times before plus');
    assertEqual(point('=(1+2)*3'), '9', 'leading =');
    assertEqual(point('-2^2'), '-4', 'power before minus');
    assertEqual(point('6÷4×2−1'), '2', 'typed signs');
    assertEqual(point('0.1+0.2'), '0.3', 'rounding');
});

test('evaluate: what is not a sum gives nothing', () => {
    for (const text of ['42', '-42', 'firefox', '1/0', '(1+2', '1+', '30.12.2026+1', '1,2,3+1']) assertEqual(point(text), null, text);
});

test('evaluate: a date is not a sum', () => {
    assertEqual(point('2026-12-30'), null, 'year first');
    assertEqual(point('2026-12-30-1'), '1983', 'a longer sum still is');
});

test('evaluate: a comma that can only group digits does so', () => {
    for (const read of [point, comma]) {
        assertEqual(read('1,000,000+1'), '1000001', 'two commas');
        assertEqual(read('1,00,000+1'), '100001', 'Indian groups');
        assertEqual(read('1,000.5+1'), '1001.5', 'with a decimal point');
        assertEqual(read('1.000,5+1'), '1001.5', 'with a decimal comma');
        assertEqual(read('1.000.000+1'), '1000001', 'two points');
    }
});

test('evaluate: a comma that cannot group digits is the decimal sign', () => {
    for (const read of [point, comma]) {
        assertEqual(read('1,5+1'), '2.5', 'one digit');
        assertEqual(read('0,125*8'), '1', 'after a zero');
        assertEqual(read('1234,567+1'), '1235.567', 'after four digits');
    }
});

test('evaluate: one comma before three digits is read as the language does', () => {
    assertEqual(point('1,000+1'), '1001', 'groups where the point is the decimal sign');
    assertEqual(comma('1,250*2'), '2.5', 'decimal where the comma is');
});

test('evaluate: % is a percentage unless a number follows', () => {
    assertEqual(point('50%+1'), '1.5', 'of one');
    assertEqual(point('200*10%'), '20', 'of a factor');
    assertEqual(point('100+10%'), '110', 'added to a sum');
    assertEqual(point('100-10%'), '90', 'taken from a sum');
    assertEqual(point('(20+30)%*4'), '2', 'of brackets');
    assertEqual(point('7%3'), '1', 'remainder');
    assertEqual(point('7%(1+2)'), '1', 'remainder of brackets');
});
