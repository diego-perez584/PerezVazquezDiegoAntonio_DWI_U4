import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { HolidaysService } from './holidays.service';

@ApiBearerAuth()
@ApiTags('holidays')
@Controller('holidays')
export class HolidaysController {
  constructor(private readonly holidaysService: HolidaysService) {}

  @Get(':year')
  async findByYear(@Param('year', ParseIntPipe) year: number) {
    const holidays = await this.holidaysService.findByYear(year);
    if (!holidays) {
      throw new ServiceUnavailableException(
        'No se pudo consultar el servicio de festivos, intenta más tarde',
      );
    }
    return holidays.map((holiday) => ({
      date: holiday.date,
      name: holiday.localName,
    }));
  }
}
