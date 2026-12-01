import assert from 'node:assert/strict'
import { test } from 'node:test'
import { key, squares } from '@crit-fumble/core-engine/utils/grid'
import { cones15ft } from '../src/areas.ts'

test('a 15-foot cone is seven squares in each of eight directions, none of them the origin', () => {
  const cones = cones15ft({ x: 10, y: 10 })
  assert.deepEqual(cones.map(cone => cone.label), ['East', 'South-east', 'South', 'South-west', 'West', 'North-west', 'North', 'North-east'])
  for (const cone of cones) {
    assert.equal(new Set(cone.tiles.map(key)).size, 7, cone.label)
    assert.ok(cone.tiles.every(tile => squares(tile, { x: 10, y: 10 }) >= 1 && squares(tile, { x: 10, y: 10 }) <= 3), cone.label)
  }
  assert.deepEqual(cones[2]!.tiles.map(key).sort(), ['10,11', '10,12', '10,13', '11,12', '11,13', '9,12', '9,13'], 'South')
  assert.deepEqual(cones[7]!.tiles.map(key).sort(), ['11,8', '11,9', '12,7', '12,8', '12,9', '13,7', '13,8'], 'North-east')
})
