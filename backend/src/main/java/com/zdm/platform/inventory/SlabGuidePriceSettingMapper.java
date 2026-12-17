package com.zdm.platform.inventory;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface SlabGuidePriceSettingMapper extends BaseMapper<SlabGuidePriceSetting> {
  @org.apache.ibatis.annotations.Update("""
      UPDATE slab_inventory
      SET guide_price_coefficient=#{coefficient}, guide_price=ROUND(cost_price * #{coefficient}, 2),
          guide_price_source='auto'
      WHERE operations_deleted=FALSE AND cost_price >= 0
        AND (guide_price_source='auto' OR (guide_price IS NULL AND guide_price_coefficient IS NULL))
      """)
  int syncGuidePrices(java.math.BigDecimal coefficient);
}
