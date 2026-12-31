package com.zdm.platform.inventory;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.zdm.platform.security.CurrentIdentity;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;

/** Publish first, then receive each new SKU through the same API as the warehouse. */
final class InventoryStockFixtures {
  private InventoryStockFixtures() {}

  static void receive(MockMvc mvc, JdbcTemplate jdbc, String kind, JsonNode product, int... quantities) throws Exception {
    receive(mvc, jdbc, kind, product, null, quantities);
  }

  static void receive(MockMvc mvc, JdbcTemplate jdbc, String kind, JsonNode product, String token, int... quantities) throws Exception {
    var context = SecurityContextHolder.getContext();
    var original = context.getAuthentication();
    String prefix = "supply-chain." + (kind.equals("finished") ? "finished-stock" : "accessory") + "-inventory.";
    var user = new CurrentIdentity(1L, 1L, 1L, 1L, "supply-chain", null, null, "入库测试", "all",
        List.of("OPERATOR"), List.of(prefix + "view", prefix + "inbound"));
    try {
      context.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, List.of()));
      jdbc.update("""
          INSERT INTO supply_warehouses(id,name,code,address,created_by_account_id)
          VALUES(98501,'商品测试仓','TEST-98501','测试仓库',1) ON DUPLICATE KEY UPDATE id=id
          """);
      for (int i = 0; i < quantities.length; i++) {
        if (quantities[i] == 0) continue;
        long sku = product.path("variants").get(i).path("id").asLong();
        var request = post("/api/admin/supply-inventory/" + kind + "/" + sku);
        if (token != null) request.header("Authorization", token);
        mvc.perform(request
            .contentType("application/json").content("""
                {"revision":0,"action":"入库","lines":[{"siteRef":"warehouse:98501","purchased":true,"quantity":%d}]}
                """.formatted(quantities[i]))).andExpect(status().isOk());
      }
    } finally {
      context.setAuthentication(original);
    }
  }
}
