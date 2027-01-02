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


const OPERATOR_ALIASES = { '×': '*', '÷': '/', '−': '-' };
const TOKEN_PATTERN = /\s*([\d.,]+|[-+*/%^()])/y;
const PLAIN_NUMBER = /^(\d+\.?\d*|\.\d+)$/;
// The last group has three digits; the ones before it may have two, as in India.
const COMMA_GROUPS = /^[1-9]\d{0,2}(,\d{2,3})*,\d{3}$/;
const POINT_GROUPS = /^[1-9]\d{0,2}(\.\d{3})+$/;
const DATE_PATTERN = /^\d{4}-\d{1,2}-\d{1,2}$/;
const MAX_PRECISION = 12;


// How the user's language writes one and a half.
function localeDecimalSign() {
    return (1.5).toLocaleString().includes(',') ? ',' : '.';
}

/**
 * A typed number with a point as its decimal sign and nothing between its groups of digits, or
 * null when it is not a number. Only one comma before three digits can be read both ways, and
 * there the language decides.
 */
function plainNumber(text, decimalSign) {
    const commas = text.split(',').length - 1;
    const points = text.split('.').length - 1;
    let plain = text;

    if (commas > 0 && points > 0) {
        const at = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
        const whole = text.slice(0, at);
        if (!(text[at] === '.' ? COMMA_GROUPS : POINT_GROUPS).test(whole)) return null;
        plain = `${whole.replace(/[.,]/g, '')}.${text.slice(at + 1)}`;
    } else if (commas > 1 || (commas === 1 && decimalSign !== ',')) {
        plain = COMMA_GROUPS.test(text) ? text.replaceAll(',', '') : text.replace(',', '.');
    } else if (commas === 1) {
        plain = text.replace(',', '.');
    } else if (points > 1 && POINT_GROUPS.test(text)) {
        plain = text.replaceAll('.', '');
    }
    return PLAIN_NUMBER.test(plain) ? plain : null;
}

function tokenize(text, decimalSign) {
    const source = text.replace(/[×÷−]/g, char => OPERATOR_ALIASES[char]).trim();
    const tokens = [];
    TOKEN_PATTERN.lastIndex = 0;
    while (TOKEN_PATTERN.lastIndex < source.length) {
        const match = TOKEN_PATTERN.exec(source);
        if (!match) return null;
        const token = /[\d.,]/.test(match[1]) ? plainNumber(match[1], decimalSign) : match[1];
        if (token === null) return null;
        tokens.push(token);
    }
    return tokens;
}


class Parser {
    constructor(tokens) {
        this._tokens = tokens;
        this._index = 0;
    }

    get isDone() {
        return this._index === this._tokens.length;
    }

    _peek() {
        return this._tokens[this._index];
    }

    _take(token) {
        if (this._peek() !== token) return false;
        this._index++;
        return true;
    }

    expression() {
        let value = this._term();
        for (;;) {
            if (this._take('+')) value += this._addend(value);
            else if (this._take('-')) value -= this._addend(value);
            else return value;
        }
    }

    // A percentage that is added or taken away is one of what stands before it: 100+10% is 110.
    _addend(base) {
        const start = this._index;
        const value = this._term();
        const isPercentage = this._index === start + 2 && this._tokens[start + 1] === '%';
        return isPercentage ? base * value : value;
    }

    // With a number or a bracket after it, % is the remainder of a division.
    _isPercentSign() {
        const next = this._tokens[this._index + 1];
        return this._peek() === '%' && (next === undefined || /^[-+*/%^)]$/.test(next));
    }

    _term() {
        let value = this._unary();
        for (;;) {
            if (this._take('*')) value *= this._unary();
            else if (this._take('/')) value /= this._unary();
            else if (!this._isPercentSign() && this._take('%')) value %= this._unary();
            else return value;
        }
    }

    _unary() {
        if (this._take('-')) return -this._unary();
        if (this._take('+')) return this._unary();
        return this._power();
    }

    _power() {
        let base = this._primary();
        if (this._isPercentSign()) {
            this._index++;
            base /= 100;
        }
        return this._take('^') ? base ** this._unary() : base;
    }

    _primary() {
        if (this._take('(')) {
            const value = this.expression();
            if (!this._take(')')) throw new Error('Missing )');
            return value;
        }
        const token = this._peek();
        if (token === undefined || !/^[\d.]/.test(token)) throw new Error('Expected number');
        this._index++;
        return parseFloat(token);
    }
}


export function evaluate(text, decimalSign = localeDecimalSign()) {
    if (DATE_PATTERN.test(text)) return null;
    const tokens = tokenize(text.startsWith('=') ? text.slice(1) : text, decimalSign);
    if (!tokens || tokens.length < 2 || !tokens.slice(1).some(token => /^[-+*/%^]$/.test(token))) return null;

    try {
        const parser = new Parser(tokens);
        const value = parser.expression();
        if (!parser.isDone || !Number.isFinite(value)) return null;
        return Number.isInteger(value) ? `${value}` : `${parseFloat(value.toPrecision(MAX_PRECISION))}`;
    } catch (_e) {
        return null;
    }
}