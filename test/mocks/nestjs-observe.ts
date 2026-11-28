import { DynamicModule, Module } from '@nestjs/common';

@Module({})
class ObserveStubModule {}

export function createObserveModule() {
  return {
    ObserveModule: {
      forRoot: (): DynamicModule => ({ module: ObserveStubModule }),
    },
    ObserveInstrument: undefined,
  };
}
