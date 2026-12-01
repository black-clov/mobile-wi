import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ENTITIES,
  openTombolaSchema,
  TOMBOLA_MANAGER_ROLES,
  tombolaConsentSchema,
  tombolaInputSchema,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity, SkipAutoAudit } from '../../common/audit';
import { CurrentUser, requirePerson, Roles, type AuthUser } from '../../common/auth';
import { ReqLocale } from '../../common/locale';
import { ApiZodBody, ApiZodResponse, zod } from '../../common/zod';
import { TombolaService } from './tombola.service';

type Locale = 'fr' | 'en';

const fairnessSchema = z.object({
  commitment: z.string().nullable(),
  seed: z.string().nullable(),
  tickets: z.array(z.number()).nullable(),
});
const baseSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  entity: z.enum(ENTITIES).nullable(),
  entriesCloseAt: z.string(),
  drawAt: z.string(),
  timeZone: z.string(),
  status: z.enum(['draft', 'open', 'closed', 'drawn']),
  participantCount: z.number(),
  winnersAnnounced: z.boolean(),
  fairness: fairnessSchema,
});
export const myTombolaSchema = baseSchema.extend({
  myTicket: z.number().nullable(),
  myTicketLabel: z.string().nullable(),
  canEnter: z.boolean(),
  prizes: z.array(
    z.object({
      id: z.string(),
      position: z.number(),
      label: z.string(),
      drawn: z.boolean(),
      winningTicket: z.number().nullable(),
      winnerName: z.string().nullable(),
      mine: z.boolean(),
      myConsent: z.boolean().nullable(),
    }),
  ),
});
const adminTombolaSchema = baseSchema.extend({
  titleFr: z.string(),
  titleEn: z.string().nullable(),
  descriptionFr: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  openedAt: z.string().nullable(),
  prizes: z.array(
    z.object({
      id: z.string(),
      position: z.number(),
      label: z.string(),
      labelFr: z.string(),
      labelEn: z.string().nullable(),
      drawnAt: z.string().nullable(),
      winner: z
        .object({
          personId: z.string(),
          name: z.string(),
          ticket: z.number(),
          consent: z.boolean().nullable(),
        })
        .nullable(),
    }),
  ),
});

/** Screen 10 for collaborators: take part, see the ticket, the countdown, the prizes and the results. */
@ApiTags('tombola')
@ApiBearerAuth()
@AuditEntity('tombola')
@Roles('collaborator')
@Controller('me/tombola')
export class MyTombolaController {
  constructor(private readonly tombola: TombolaService) {}

  @Get()
  @ApiZodResponse(z.object({ tombola: myTombolaSchema.nullable() }))
  async current(@CurrentUser() user: AuthUser, @ReqLocale() l: Locale) {
    return { tombola: await this.tombola.current(requirePerson(user), l) };
  }

  @Get(':id')
  @ApiZodResponse(myTombolaSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tombola.getForPerson(requirePerson(user), id, l);
  }

  @Put(':id/ticket')
  @SkipAutoAudit()
  @ApiZodResponse(myTombolaSchema)
  enter(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tombola.enter(user, requirePerson(user), id, l);
  }

  @Put(':id/prizes/:prizeId/consent')
  @SkipAutoAudit()
  @ApiZodBody(tombolaConsentSchema)
  @ApiZodResponse(myTombolaSchema)
  consent(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('prizeId', ParseUUIDPipe) prizeId: string,
    @Body(zod(tombolaConsentSchema)) body: z.infer<typeof tombolaConsentSchema>,
  ) {
    return this.tombola.consent(user, requirePerson(user), id, prizeId, body.announce, l);
  }
}

/** Back-office: HR and super admins prepare, open and draw the tombola, and publish the results. */
@ApiTags('admin: tombola')
@ApiBearerAuth()
@AuditEntity('tombola')
@Roles(...TOMBOLA_MANAGER_ROLES)
@Controller('admin/tombolas')
export class AdminTombolaController {
  constructor(private readonly tombola: TombolaService) {}

  @Get()
  @ApiZodResponse(z.array(adminTombolaSchema))
  list(@ReqLocale() l: Locale) {
    return this.tombola.listAdmin(l);
  }

  @Get(':id')
  @ApiZodResponse(adminTombolaSchema)
  get(@ReqLocale() l: Locale, @Param('id', ParseUUIDPipe) id: string) {
    return this.tombola.getAdmin(id, l);
  }

  @Post()
  @SkipAutoAudit()
  @ApiZodBody(tombolaInputSchema)
  @ApiZodResponse(adminTombolaSchema, 201)
  create(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Body(zod(tombolaInputSchema)) body: z.infer<typeof tombolaInputSchema>,
  ) {
    return this.tombola.create(user, body, l);
  }

  @Put(':id')
  @SkipAutoAudit()
  @ApiZodBody(tombolaInputSchema)
  @ApiZodResponse(adminTombolaSchema)
  update(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(tombolaInputSchema)) body: z.infer<typeof tombolaInputSchema>,
  ) {
    return this.tombola.update(user, id, body, l);
  }

  @Delete(':id')
  @SkipAutoAudit()
  @ApiZodResponse(z.object({ id: z.string(), deleted: z.boolean() }))
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tombola.remove(user, id);
  }

  @Post(':id/open')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodBody(openTombolaSchema)
  @ApiZodResponse(adminTombolaSchema)
  open(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(openTombolaSchema)) body: z.infer<typeof openTombolaSchema>,
  ) {
    return this.tombola.open(user, id, body.announce, l);
  }

  @Post(':id/draw')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodResponse(adminTombolaSchema)
  draw(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tombola.drawNext(user, id, l);
  }

  @Post(':id/announce')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodResponse(adminTombolaSchema)
  announce(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tombola.announceWinners(user, id, l);
  }
}

@Module({
  controllers: [MyTombolaController, AdminTombolaController],
  providers: [TombolaService],
})
export class TombolaModule {}
