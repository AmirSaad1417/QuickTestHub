import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AssistantAnswer} from '../src/components/AssistantAnswer';

const render=(text:string)=>renderToStaticMarkup(createElement(AssistantAnswer,{text}));
test('assistant formatting keeps headings, labels, steps, bullets, identifiers and tables',()=>{
 const html=render('### Report\n**Severity:** Pending\n\n1. Open\n2. Save\n- Verify\n\n| ID | Expected |\n|:---|---:|\n| TC-05 | Red |');
 for(const part of ['<h3>Report','<strong>Severity:</strong>','<ol>','<ul>','<table>','scope="col"','TC-05','tabindex="0"'])assert.ok(html.toLowerCase().includes(part.toLowerCase()),part);
 assert.doesNotMatch(html,/\*\*|\| ID/);
});
test('HTML, scripts, links and images in replies cannot create active content',()=>{
 const html=render('**<img src=x onerror=alert(1)>**\n<script>bad()</script>\n[x](javascript:bad)\nA < B\nTC-003');
 assert.doesNotMatch(html,/<(?:img|script|a)\b/i);
 assert.match(html,/&lt;img/);
 assert.match(html,/A &lt; B\nTC-003/);
});