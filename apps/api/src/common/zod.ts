import { applyDecorators, BadRequestException, PipeTransform } from '@nestjs/common';
import { ApiBody, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { z, type ZodType } from 'zod';

/** Validates a request part with a shared Zod schema; errors become RFC 9457 field errors. */
export class ZodPipe<T extends ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) {
      throw new BadRequestException({
        title: 'Validation failed',
        errors: result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      });
    }
    return result.data;
  }
}

export const zod = <T extends ZodType>(schema: T) => new ZodPipe(schema);

type JsonSchema = Record<string, unknown>;

/** Converts a Zod schema into an OpenAPI-compatible JSON schema (inline, no $schema key). */
export function toOpenApi(schema: ZodType, io: 'input' | 'output' = 'input'): JsonSchema {
  const json = z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
    target: 'openapi-3.0',
  }) as JsonSchema;
  delete json.$schema;
  return json;
}

export function ApiZodBody(schema: ZodType) {
  return ApiBody({ schema: toOpenApi(schema) as never });
}

export function ApiZodResponse(schema: ZodType, status = 200) {
  return ApiResponse({ status, schema: toOpenApi(schema, 'output') as never });
}

/** Documents query parameters from a Zod object schema. */
export function ApiZodQuery(schema: z.ZodObject) {
  const decorators = Object.entries(schema.shape).map(([name, field]) =>
    ApiQuery({
      name,
      required: !(field as ZodType).safeParse(undefined).success,
      schema: toOpenApi(field as ZodType) as never,
    }),
  );
  return applyDecorators(...decorators);
}
