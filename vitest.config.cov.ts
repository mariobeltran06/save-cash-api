import { defineConfig, type ViteUserConfig } from 'vitest/config';

type Coverage = NonNullable<NonNullable<ViteUserConfig['test']>['coverage']>;
type IgnoreNode = NonNullable<Coverage['ignoreNode']>;

/**
 * For each type in a decorated class, the compiler writes
 * `typeof User === "undefined" ? Object : User`. Nobody wrote that `Object` and
 * no test can reach it, so that branch doesn't count. All of our own code does.
 */
const isCompiledType: IgnoreNode = (node, type) =>
  type === 'branch' &&
  node.type === 'ConditionalExpression' &&
  node.test.type === 'BinaryExpression' &&
  node.test.left.type === 'UnaryExpression' &&
  node.test.left.operator === 'typeof' &&
  node.test.right.type === 'Literal' &&
  node.test.right.value === 'undefined' &&
  node.consequent.type === 'Identifier' &&
  node.consequent.name === 'Object';

/** The unit and the e2e tests together, so that no file has to be left out. */
export default defineConfig({
  test: {
    projects: ['vitest.config.ts', 'vitest.config.e2e.ts'],
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts'],
      ignoreNode: isCompiledType,
      thresholds: { 100: true },
    },
  },
});
